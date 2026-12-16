// Інтеграційні тести сценарію видалення: прострочені неоплачені бронювання (Ліза)
const { db, resetDb, seedAll, count } = require('../helpers/fixtures');
const { deleteExpiredBookings, getFreeSeats } = require('../../src/services/bookingService');

beforeEach(async () => {
  await resetDb();
  await seedAll();
  // Прострочене неоплачене бронювання (id 4) з двома квитками на сеанс 1 (місця 3 і 4)
  await db('bookings').insert({
    customer_id: 2, status: 'pending', created_at: '2020-01-01 10:00', expires_at: '2020-01-01 10:15',
  });
  await db('tickets').insert([
    { booking_id: 4, screening_id: 1, seat_id: 3, price: 150 },
    { booking_id: 4, screening_id: 1, seat_id: 4, price: 225 },
  ]);
});

afterAll(() => db.destroy());

test('видаляє прострочені pending-бронювання разом з квитками (ON DELETE CASCADE)', async () => {
  const result = await deleteExpiredBookings();
  expect(result).toEqual({ deleted_bookings: 1, deleted_tickets: 2, booking_ids: [4] });
  expect(await db('bookings').where({ booking_id: 4 })).toHaveLength(0);
  expect(await db('tickets').where({ booking_id: 4 })).toHaveLength(0);
});

test('місця видаленого бронювання знову вільні', async () => {
  expect((await getFreeSeats(1)).seats.map((s) => s.seat_id)).toEqual([5, 6]);
  await deleteExpiredBookings();
  expect((await getFreeSeats(1)).seats.map((s) => s.seat_id)).toEqual([3, 4, 5, 6]);
});

test('оплачені (навіть зі старим expires_at) і непрострочені бронювання залишаються', async () => {
  await deleteExpiredBookings();
  // 1 і 2 оплачені (у 2 expires_at у 2019 році), 3 - pending до 2029 року
  expect(await db('bookings').orderBy('booking_id').pluck('booking_id')).toEqual([1, 2, 3]);
  expect(await count('tickets')).toBe(4);
  expect(await count('payments')).toBe(2);
});

test('якщо видаляти нічого, повертає нулі', async () => {
  await deleteExpiredBookings();
  expect(await deleteExpiredBookings()).toEqual({ deleted_bookings: 0, deleted_tickets: 0, booking_ids: [] });
});
