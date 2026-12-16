// Інтеграційні тести сценарію видалення: зняття фільму з прокату (soft delete) (Даша)
const { db, resetDb, seedAll, count } = require('../helpers/fixtures');
const { softDeleteMovie, searchMovies } = require('../../src/services/movieService');
const { getSchedule } = require('../../src/services/screeningService');
const { NotFoundError, ConflictError } = require('../../src/errors');

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

test('позначає фільм deleted_at і видаляє його майбутні сеанси без квитків', async () => {
  const result = await softDeleteMovie(2); // Початок: один майбутній сеанс (2) без квитків
  expect(result).toMatchObject({ movie_id: 2, title: 'Початок', removed_future_screenings: 1 });
  expect(result.deleted_at).not.toBeNull();

  const movie = await db('movies').where({ movie_id: 2 }).first();
  expect(movie).toBeDefined(); // рядок не видалено фізично
  expect(movie.deleted_at).not.toBeNull();
  expect(await db('screenings').where({ movie_id: 2 })).toHaveLength(0);
  // жанри фільму залишились (дані для аналітики)
  expect(await db('movie_genres').where({ movie_id: 2 })).toHaveLength(2);
});

test('знятий фільм не показується в пошуку і розкладі', async () => {
  await softDeleteMovie(2);
  const search = await searchMovies({ search: 'Початок' });
  expect(search.total).toBe(0);
  // додаємо сеанс знятого фільму напряму в базу: розклад однаково його не показує
  await db('screenings').insert({ movie_id: 2, hall_id: 2, start_time: '2030-01-10 20:00', base_price: 100 });
  const schedule = await getSchedule({ date: '2030-01-10' });
  expect(schedule.items.map((s) => s.title)).not.toContain('Початок');
});

test('минулі сеанси і продані квитки залишаються (історія продажів)', async () => {
  // Інтерстеллар має майбутній сеанс з квитками, тому спершу перевіримо фільм з минулим сеансом:
  await db('tickets').where({ screening_id: 1 }).del(); // звільняємо майбутній сеанс 1
  const result = await softDeleteMovie(1);
  expect(result.removed_future_screenings).toBe(1); // сеанс 1
  expect(await db('screenings').where({ screening_id: 4 })).toHaveLength(1); // минулий сеанс 4 залишився
  expect(await db('tickets').where({ screening_id: 4 })).toHaveLength(1);
});

test('неоплачене бронювання теж блокує зняття з прокату (місця вже зарезервовані)', async () => {
  await expect(softDeleteMovie(3)).rejects.toBeInstanceOf(ConflictError); // 1+1: pending-бронювання на сеанс 3
});

test('не можна зняти фільм, якщо на майбутні сеанси продано квитки: нічого не змінено', async () => {
  const err = await softDeleteMovie(1).catch((e) => e);
  expect(err).toBeInstanceOf(ConflictError);
  expect(err.message).toMatch(/на 1 майбутніх сеансів уже продано квитки/);
  expect((await db('movies').where({ movie_id: 1 }).first()).deleted_at).toBeNull();
  expect(await count('screenings')).toBe(4);
});

test('повторне видалення і неіснуючий фільм', async () => {
  await softDeleteMovie(2);
  await expect(softDeleteMovie(2)).rejects.toBeInstanceOf(ConflictError);
  await expect(softDeleteMovie(999)).rejects.toBeInstanceOf(NotFoundError);
});

test('каскад у схемі: фізичне видалення фільму видаляє його зв\'язки з жанрами (ON DELETE CASCADE)', async () => {
  await db('tickets').where({ screening_id: 3 }).del();
  await db('screenings').where({ movie_id: 3 }).del();
  await db('movies').where({ movie_id: 3 }).del();
  expect(await db('movie_genres').where({ movie_id: 3 })).toHaveLength(0);
});
