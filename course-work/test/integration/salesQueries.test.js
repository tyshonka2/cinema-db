// Інтеграційні тести простих SELECT-запитів: бронювання клієнта і вільні місця (Ліза)
const { db, resetDb, seedAll } = require('../helpers/fixtures');
const { getCustomerBookings, getFreeSeats } = require('../../src/services/bookingService');
const { ValidationError, NotFoundError } = require('../../src/errors');

beforeAll(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

describe('getCustomerBookings', () => {
  test('бронювання від нових до старих з кількістю квитків і сумою', async () => {
    const res = await getCustomerBookings(1);
    expect(res.total).toBe(2);
    expect(res.items.map((b) => [b.booking_id, b.status, b.tickets_count, b.total])).toEqual([
      [1, 'paid', 2, 300],
      [2, 'paid', 1, 200],
    ]);
  });

  test('фільтр за статусом і пагінація', async () => {
    expect((await getCustomerBookings(2, { status: 'paid' })).total).toBe(0);
    expect((await getCustomerBookings(2, { status: 'pending' })).items.map((b) => b.booking_id)).toEqual([3]);
    const page = await getCustomerBookings(1, { limit: '1', offset: '1' });
    expect(page.total).toBe(2);
    expect(page.items.map((b) => b.booking_id)).toEqual([2]);
  });

  test('помилки', async () => {
    await expect(getCustomerBookings(99)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getCustomerBookings(1, { status: 'lost' })).rejects.toBeInstanceOf(ValidationError);
    await expect(getCustomerBookings('abc')).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('getFreeSeats', () => {
  test('вільні місця залу сеансу за рядами з цінами', async () => {
    const res = await getFreeSeats(1);
    expect(res).toMatchObject({ screening_id: 1, start_time: '2030-01-10 10:00:00', free_count: 4 });
    expect(res.seats.map((s) => [s.seat_id, s.row_number, s.seat_number, s.price])).toEqual([
      [3, 1, 3, 150],
      [4, 2, 1, 225],
      [5, 2, 2, 225],
      [6, 2, 3, 225],
    ]);
  });

  test('місце з неоплаченого бронювання теж зайняте', async () => {
    const res = await getFreeSeats(3);
    expect(res.seats.map((s) => s.seat_id)).not.toContain(8);
    expect(res.free_count).toBe(5);
  });

  test('неіснуючий сеанс', async () => {
    await expect(getFreeSeats(99)).rejects.toBeInstanceOf(NotFoundError);
  });
});
