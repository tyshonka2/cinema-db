// Інтеграційні тести простих SELECT-запитів: розклад і пошук фільмів (Даша)
const { db, resetDb, seedAll } = require('../helpers/fixtures');
const { getSchedule } = require('../../src/services/screeningService');
const { searchMovies } = require('../../src/services/movieService');
const { ValidationError } = require('../../src/errors');

beforeAll(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

describe('getSchedule', () => {
  test('сеанси на дату, відсортовані за часом, з назвами фільмів і залів', async () => {
    const res = await getSchedule({ date: '2030-01-10' });
    expect(res.total).toBe(3);
    expect(res.items.map((s) => [s.start_time, s.title, s.hall_name])).toEqual([
      ['2030-01-10 10:00:00', 'Інтерстеллар', 'Зал 1'],
      ['2030-01-10 12:00:00', '1+1', 'IMAX'],
      ['2030-01-10 15:00:00', 'Початок', 'Зал 1'],
    ]);
  });

  test('фільтр за типом залу', async () => {
    const res = await getSchedule({ date: '2030-01-10', hallType: 'imax' });
    expect(res.items.map((s) => s.screening_id)).toEqual([3]);
  });

  test('пагінація LIMIT/OFFSET, total рахує всі рядки', async () => {
    const page2 = await getSchedule({ date: '2030-01-10', limit: '2', offset: '2' });
    expect(page2.total).toBe(3);
    expect(page2.items.map((s) => s.title)).toEqual(['Початок']);
  });

  test('дата без сеансів і неправильні параметри', async () => {
    expect((await getSchedule({ date: '2031-01-01' })).items).toEqual([]);
    await expect(getSchedule({ date: '10.01.2030' })).rejects.toBeInstanceOf(ValidationError);
    await expect(getSchedule({ date: '2030-01-10', hallType: 'cinema4d' })).rejects.toBeInstanceOf(ValidationError);
    await expect(getSchedule({ date: '2030-01-10', limit: 500 })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('searchMovies', () => {
  test('пошук за частиною назви без урахування регістру, з жанрами', async () => {
    const res = await searchMovies({ search: 'ПОЧА' });
    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({ title: 'Початок', genres: ['Драма', 'Фантастика'] });
  });

  test('фільтр за жанром і сортування за назвою', async () => {
    const res = await searchMovies({ genre: 'драма' });
    expect(res.items.map((m) => m.title)).toEqual(['1+1', 'Початок']);
  });

  test('символи % і _ шукаються буквально (екранування)', async () => {
    expect((await searchMovies({ search: '%' })).total).toBe(0);
    expect((await searchMovies({ search: '1+1' })).total).toBe(1);
  });

  test('пагінація', async () => {
    const res = await searchMovies({ limit: 1, offset: 1 });
    expect(res.total).toBe(3);
    expect(res.items.map((m) => m.title)).toEqual(['Інтерстеллар']);
  });
});
