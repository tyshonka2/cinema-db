// HTTP-тести маршрутів продажів (Ліза)
const request = require('supertest');
const app = require('../../src/app');
const { db, resetDb, seedAll } = require('../helpers/fixtures');

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

test('POST /bookings: 201, потім 409 за те саме місце, 400 для неправильних даних', async () => {
  const created = await request(app).post('/bookings').send({ customerId: 2, screeningId: 1, seatIds: [3] });
  expect(created.status).toBe(201);
  expect(created.body).toMatchObject({ status: 'pending', total: 150 });

  const again = await request(app).post('/bookings').send({ customerId: 1, screeningId: 1, seatIds: [3] });
  expect(again.status).toBe(409);
  expect(again.body.details).toEqual({ takenSeatIds: [3] });

  const invalid = await request(app).post('/bookings').send({ customerId: 2, screeningId: 1, seatIds: [] });
  expect(invalid.status).toBe(400);
});

test('POST /bookings/:id/pay: 200, повторно 409, неіснуюче 404', async () => {
  const paid = await request(app).post('/bookings/3/pay').send({ method: 'card' });
  expect(paid.status).toBe(200);
  expect(paid.body.payment.amount).toBe(180);
  expect((await request(app).post('/bookings/3/pay').send({ method: 'card' })).status).toBe(409);
  expect((await request(app).post('/bookings/999/pay').send({ method: 'card' })).status).toBe(404);
});

test('DELETE /bookings/expired: 200 з кількістю видалених', async () => {
  const res = await request(app).delete('/bookings/expired');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ deleted_bookings: 0, deleted_tickets: 0, booking_ids: [] });
});

test('GET /customers/:id/bookings і GET /screenings/:id/free-seats', async () => {
  const bookings = await request(app).get('/customers/1/bookings').query({ status: 'paid' });
  expect(bookings.status).toBe(200);
  expect(bookings.body.total).toBe(2);

  const seats = await request(app).get('/screenings/1/free-seats');
  expect(seats.status).toBe(200);
  expect(seats.body.free_count).toBe(4);
  expect((await request(app).get('/screenings/99/free-seats')).status).toBe(404);
});

test('аналітика продажів', async () => {
  const revenue = await request(app).get('/analytics/revenue-by-month');
  expect(revenue.status).toBe(200);
  expect(revenue.body).toHaveLength(2);
  const top = await request(app).get('/analytics/top-customers').query({ limit: 5 });
  expect(top.status).toBe(200);
  expect(top.body[0].customer).toBe('Олена Коваленко');
});

test('маршрути Даші не зламались після підключення маршрутів Лізи', async () => {
  expect((await request(app).get('/screenings').query({ date: '2030-01-10' })).status).toBe(200);
  expect((await request(app).get('/analytics/top-movies-by-genre')).status).toBe(200);
});
