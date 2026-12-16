// Інтеграційні тести аналітики продажів (Ліза): перевіряємо, що цифри правильні
const { db, resetDb, seedAll } = require('../helpers/fixtures');
const { revenueByMonth, topCustomers } = require('../../src/services/salesAnalyticsService');
const { ValidationError } = require('../../src/errors');

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

describe('revenueByMonth', () => {
  test('виторг за місяцями, приріст до попереднього місяця і наростаючий підсумок', async () => {
    // fixtures: оплата 200 грн у 2019-12 і 300 грн у 2029-12
    expect(await revenueByMonth()).toEqual([
      { month: '2019-12', payments_count: 1, customers_count: 1, revenue: 200,
        prev_revenue: null, growth_pct: null, cumulative_revenue: 200 },
      { month: '2029-12', payments_count: 1, customers_count: 1, revenue: 300,
        prev_revenue: 200, growth_pct: 50, cumulative_revenue: 500 },
    ]);
  });

  test('кілька оплат за місяць підсумовуються', async () => {
    await db('payments').insert({ booking_id: 3, amount: 180, method: 'card', paid_at: '2029-12-03 12:00' });
    const rows = await revenueByMonth();
    expect(rows[1]).toMatchObject({ month: '2029-12', payments_count: 2, customers_count: 2, revenue: 480,
      growth_pct: 140, cumulative_revenue: 680 });
  });
});

describe('topCustomers', () => {
  test('рахує лише оплачені бронювання, рейтинг, частку і сегмент', async () => {
    // Андрій має лише неоплачене бронювання, тому в рейтинг не потрапляє
    expect(await topCustomers()).toEqual([
      expect.objectContaining({ rank: 1, customer: 'Олена Коваленко', paid_bookings: 2, tickets: 3,
        spent: 500, share_pct: 100, segment: 'постійний', last_purchase: '2029-12-01 10:05:00' }),
    ]);
  });

  test('після оплати Андрій з\'являється в рейтингу, limit обмежує кількість', async () => {
    await db('bookings').where({ booking_id: 3 }).update({ status: 'paid' });
    await db('payments').insert({ booking_id: 3, amount: 180, method: 'card' });
    const rows = await topCustomers();
    expect(rows.map((r) => [r.rank, r.customer, r.spent, r.segment])).toEqual([
      [1, 'Олена Коваленко', 500, 'постійний'],
      [2, 'Андрій Шевченко', 180, 'разовий'],
    ]);
    expect(rows[0].share_pct + rows[1].share_pct).toBeCloseTo(100, 0);
    expect(await topCustomers({ limit: '1' })).toHaveLength(1);
  });

  test('неправильний limit', async () => {
    await expect(topCustomers({ limit: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(topCustomers({ limit: 500 })).rejects.toBeInstanceOf(ValidationError);
  });
});
