// Інтеграційні тести сценарію створення: бронювання кількох місць (Ліза)
const { db, resetDb, seedAll, count } = require('../helpers/fixtures');
const { createBooking } = require('../../src/services/bookingService');
const { softDeleteMovie } = require('../../src/services/movieService');
const { ValidationError, NotFoundError, ConflictError } = require('../../src/errors');

// Нагадування з fixtures.js:
//  зал 1: місця 1..6 (ряд 2 = місця 4,5,6 - VIP), зал 2: місця 7..12 (VIP: 10,11,12)
//  сеанс 1: зал 1, 2030-01-10 10:00, 150 грн, зайняті місця 1 і 2
//  сеанс 3: зал 2, 2030-01-10 12:00, 180 грн, зайняте місце 8 (неоплачене бронювання)
//  сеанс 4: минулий (2020)

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

async function expectNothingCreated() {
  expect(await count('bookings')).toBe(3);
  expect(await count('tickets')).toBe(4);
}

describe('createBooking: успішне бронювання', () => {
  test('створює бронювання і квитки, VIP-місце дорожче в 1.5 раза', async () => {
    const booking = await createBooking({ customerId: 2, screeningId: 1, seatIds: [3, 4] });

    expect(booking).toMatchObject({ booking_id: 4, customer_id: 2, status: 'pending', total: 375, payment: null });
    expect(booking.tickets.map((t) => [t.seat_id, t.row_number, t.seat_number, t.seat_type, t.price])).toEqual([
      [3, 1, 3, 'standard', 150],
      [4, 2, 1, 'vip', 225],
    ]);
    expect(booking.tickets[0]).toMatchObject({ title: 'Інтерстеллар', start_time: '2030-01-10 10:00:00' });
    expect(await count('tickets')).toBe(6);
  });

  test('час на оплату: 15 хвилин від створення', async () => {
    const booking = await createBooking({ customerId: 2, screeningId: 1, seatIds: [3] });
    const { rows } = await db.raw('SELECT expires_at - created_at AS ttl FROM bookings WHERE booking_id = ?', [booking.booking_id]);
    expect(rows[0].ttl).toMatchObject({ minutes: 15 });
  });
});

describe('createBooking: валідація, стан і відкат транзакції', () => {
  test('частина місць уже зайнята: ConflictError зі списком, нічого не створено', async () => {
    const err = await createBooking({ customerId: 2, screeningId: 1, seatIds: [2, 3] }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.details).toEqual({ takenSeatIds: [2] });
    await expectNothingCreated();
  });

  test('місце з іншого залу або неіснуюче: ValidationError', async () => {
    await expect(createBooking({ customerId: 2, screeningId: 1, seatIds: [3, 7] })).rejects.toBeInstanceOf(ValidationError);
    await expect(createBooking({ customerId: 2, screeningId: 1, seatIds: [999] })).rejects.toBeInstanceOf(ValidationError);
    await expectNothingCreated();
  });

  test('минулий сеанс: ConflictError', async () => {
    await expect(createBooking({ customerId: 2, screeningId: 4, seatIds: [9] })).rejects.toBeInstanceOf(ConflictError);
    await expectNothingCreated();
  });

  test('фільм знято з прокату: ConflictError', async () => {
    await softDeleteMovie(2);
    await db('screenings').insert({ movie_id: 2, hall_id: 1, start_time: '2030-03-01 10:00', base_price: 100 }); // id 5
    await expect(createBooking({ customerId: 2, screeningId: 5, seatIds: [3] })).rejects.toThrow(/знято з прокату/);
  });

  test('неіснуючий клієнт або сеанс: NotFoundError', async () => {
    await expect(createBooking({ customerId: 99, screeningId: 1, seatIds: [3] })).rejects.toBeInstanceOf(NotFoundError);
    await expect(createBooking({ customerId: 2, screeningId: 99, seatIds: [3] })).rejects.toBeInstanceOf(NotFoundError);
    await expectNothingCreated();
  });

  test.each([
    ['порожній список', []],
    ['дублікати', [3, 3]],
    ['більше 10 місць', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
    ['не числа', ['3']],
    ['не список', 3],
  ])('неправильні seatIds (%s): ValidationError', async (name, seatIds) => {
    await expect(createBooking({ customerId: 2, screeningId: 1, seatIds })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('createBooking: паралельні запити', () => {
  test('два клієнти одночасно бронюють одне місце: успішний лише один, другий відкочується повністю', async () => {
    const results = await Promise.allSettled([
      createBooking({ customerId: 1, screeningId: 1, seatIds: [5, 6] }),
      createBooking({ customerId: 2, screeningId: 1, seatIds: [5] }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toBeInstanceOf(ConflictError);

    // місце 5 продано рівно один раз, а невдале бронювання не залишилось без квитків
    expect(await db('tickets').where({ screening_id: 1, seat_id: 5 })).toHaveLength(1);
    expect(await count('bookings')).toBe(4);
    const empty = await db('bookings as b')
      .whereNotExists(db('tickets as t').whereRaw('t.booking_id = b.booking_id').select(db.raw('1')));
    expect(empty).toHaveLength(0);
  });
});
