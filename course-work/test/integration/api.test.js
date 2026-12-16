// HTTP-тести: перевіряємо, що API повертає правильні статуси і JSON (Даша)
const request = require('supertest');
const app = require('../../src/app');
const { db, resetDb, seedAll } = require('../helpers/fixtures');

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

test('GET /screenings: 200 і розклад', async () => {
  const res = await request(app).get('/screenings').query({ date: '2030-01-10', limit: 2 });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ total: 3, limit: 2, offset: 0 });
  expect(res.body.items).toHaveLength(2);
});

test('GET /movies?search=...: пошук з кирилицею', async () => {
  const res = await request(app).get('/movies').query({ search: 'інтер' });
  expect(res.status).toBe(200);
  expect(res.body.items[0].title).toBe('Інтерстеллар');
});

test('POST /movies: 201 при успіху, 400 при помилці валідації, 409 при конфлікті', async () => {
  const body = {
    title: 'Аватар', durationMin: 162, ageRating: '12+', genres: ['Фантастика'],
    screenings: [{ hallId: 2, startTime: '2030-05-01 19:00', basePrice: 250 }],
  };
  const created = await request(app).post('/movies').send(body);
  expect(created.status).toBe(201);
  expect(created.body.screenings).toHaveLength(1);

  const invalid = await request(app).post('/movies').send({ ...body, ageRating: '100+' });
  expect(invalid.status).toBe(400);
  expect(invalid.body.error).toBeDefined();

  const conflict = await request(app).post('/movies').send({ ...body, title: 'Інший фільм' });
  expect(conflict.status).toBe(409);
});

test('PATCH /screenings/:id: 200, потім 409 для застарілої версії', async () => {
  const first = await request(app).patch('/screenings/2').send({ startTime: '2030-01-10 18:00', version: 1 });
  expect(first.status).toBe(200);
  expect(first.body.version).toBe(2);
  const stale = await request(app).patch('/screenings/2').send({ startTime: '2030-01-10 19:00', version: 1 });
  expect(stale.status).toBe(409);
  expect(stale.body.details).toEqual({ expectedVersion: 1, currentVersion: 2 });
});

test('DELETE /movies/:id: 200, 404 і 409', async () => {
  expect((await request(app).delete('/movies/2')).status).toBe(200);
  expect((await request(app).delete('/movies/2')).status).toBe(409);
  expect((await request(app).delete('/movies/999')).status).toBe(404);
  expect((await request(app).delete('/movies/abc')).status).toBe(400);
});

test('аналітика, неіснуючий маршрут і некоректний JSON', async () => {
  expect((await request(app).get('/analytics/top-movies-by-genre')).status).toBe(200);
  expect((await request(app).get('/analytics/hall-occupancy').query({ from: '2030-01-10', to: '2030-01-10' })).status)
    .toBe(200);
  expect((await request(app).get('/nope')).status).toBe(404);
  const bad = await request(app).post('/movies').set('Content-Type', 'application/json').send('{bad');
  expect(bad.status).toBe(400);
});
