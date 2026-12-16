// Інтеграційні тести сценарію оновлення: оплата бронювання з песимістичним блокуванням (Ліза)
const { db, resetDb, seedAll, count } = require('../helpers/fixtures');
const { payBooking } = require('../../src/services/bookingService');
const { ValidationError, NotFoundError, ConflictError } = require('../../src/errors');

// Бронювання з fixtures.js: 1 і 2 оплачені, 3 - pending (1 квиток за 180 грн, оплатити до 2029-12-02)

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

test('оплата: створюється payment на суму квитків, статус стає paid', async () => {
  const booking = await payBooking(3, { method: 'apple_pay' });
  expect(booking).toMatchObject({ booking_id: 3, status: 'paid', total: 180 });
  expect(booking.payment).toMatchObject({ booking_id: 3, amount: 180, method: 'apple_pay' });
  expect(await count('payments')).toBe(3);
});

test('повторна оплата: ConflictError, друга оплата не створюється', async () => {
  await expect(payBooking(1, { method: 'card' })).rejects.toThrow(/вже оплачено/);
  expect(await count('payments')).toBe(2);
});

test('прострочене бронювання: ConflictError', async () => {
  await db('bookings').insert({
    customer_id: 2, status: 'pending', created_at: '2020-01-01 10:00', expires_at: '2020-01-01 10:15',
  }); // id 4
  await db('tickets').insert({ booking_id: 4, screening_id: 1, seat_id: 3, price: 150 });
  await expect(payBooking(4, { method: 'card' })).rejects.toThrow(/Час на оплату/);
  expect((await db('bookings').where({ booking_id: 4 }).first()).status).toBe('pending');
});

test('скасоване бронювання і бронювання без квитків: ConflictError', async () => {
  await db('bookings').where({ booking_id: 3 }).update({ status: 'cancelled' });
  await expect(payBooking(3, { method: 'card' })).rejects.toThrow(/скасовано/);

  await db('bookings').insert({ customer_id: 2, status: 'pending', expires_at: '2099-01-01 00:00' }); // id 4
  await expect(payBooking(4, { method: 'card' })).rejects.toThrow(/немає квитків/);
  expect(await count('payments')).toBe(2);
});

test('неправильний спосіб оплати і неіснуюче бронювання', async () => {
  await expect(payBooking(3, { method: 'bitcoin' })).rejects.toBeInstanceOf(ValidationError);
  await expect(payBooking(3, {})).rejects.toBeInstanceOf(ValidationError);
  await expect(payBooking(999, { method: 'card' })).rejects.toBeInstanceOf(NotFoundError);
});

test('дві одночасні оплати одного бронювання: успішна лише одна (FOR UPDATE)', async () => {
  const results = await Promise.allSettled([
    payBooking(3, { method: 'card' }),
    payBooking(3, { method: 'cash' }),
  ]);
  const ok = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected');
  expect(ok).toHaveLength(1);
  expect(failed).toHaveLength(1);
  expect(failed[0].reason).toBeInstanceOf(ConflictError);
  expect(await db('payments').where({ booking_id: 3 })).toHaveLength(1);
});
