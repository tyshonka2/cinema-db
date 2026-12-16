// Інтеграційні тести аналітичних запитів (Даша): перевіряємо, що цифри правильні
const { db, resetDb, seedAll } = require('../helpers/fixtures');
const { hallOccupancy, topMoviesByGenre } = require('../../src/services/catalogAnalyticsService');
const { ValidationError } = require('../../src/errors');

beforeAll(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

describe('hallOccupancy', () => {
  test('заповнюваність кожного сеансу, середня по залу і рейтинг у залі', async () => {
    const rows = await hallOccupancy({ from: '2030-01-10', to: '2030-01-10' });
    expect(rows).toEqual([
      // зал IMAX: сеанс 3 має 1 квиток з 6 місць
      expect.objectContaining({ hall_name: 'IMAX', screening_id: 3, tickets_sold: 1, seats_total: 6,
        occupancy_pct: 16.7, hall_avg_occupancy_pct: 16.7, rank_in_hall: 1 }),
      // зал 1: сеанс 1 має 2 квитки (33.3%), сеанс 2 порожній (0%), середнє 16.7%
      expect.objectContaining({ hall_name: 'Зал 1', screening_id: 1, tickets_sold: 2,
        occupancy_pct: 33.3, hall_avg_occupancy_pct: 16.7, rank_in_hall: 1 }),
      expect.objectContaining({ hall_name: 'Зал 1', screening_id: 2, tickets_sold: 0,
        occupancy_pct: 0, rank_in_hall: 2 }),
    ]);
  });

  test('період фільтрує сеанси', async () => {
    const rows = await hallOccupancy({ from: '2020-01-01', to: '2020-01-01' });
    expect(rows.map((r) => r.screening_id)).toEqual([4]);
  });

  test('неправильний період', async () => {
    await expect(hallOccupancy({ from: '2030-02-01', to: '2030-01-01' })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('topMoviesByGenre', () => {
  test('рахує лише оплачені квитки і ранжує фільми в кожному жанрі', async () => {
    const rows = await topMoviesByGenre({ limit: 2 });
    const byGenre = (g) => rows.filter((r) => r.genre === g).map((r) => [r.rank_in_genre, r.title, r.revenue]);

    // Інтерстеллар: 2 x 150 (сеанс 1) + 1 x 200 (сеанс 4) = 500, усе оплачено
    expect(byGenre('Фантастика')).toEqual([[1, 'Інтерстеллар', 500], [2, 'Початок', 0]]);
    // 1+1 має лише неоплачене бронювання, тому виторг 0
    expect(byGenre('Драма')).toEqual([[1, '1+1', 0], [2, 'Початок', 0]]);
    const interstellar = rows.find((r) => r.title === 'Інтерстеллар');
    expect(interstellar).toMatchObject({ tickets_sold: 3, share_of_genre_pct: 100 });
  });

  test('limit обмежує кількість фільмів на жанр', async () => {
    const rows = await topMoviesByGenre({ limit: 1 });
    expect(rows.every((r) => r.rank_in_genre === 1)).toBe(true);
    expect(rows).toHaveLength(3); // по одному на кожен з 3 жанрів
  });
});
