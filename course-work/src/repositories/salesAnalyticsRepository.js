// Аналітичні запити по продажах (частина Лізи).

// Виторг за місяцями з динамікою.
// Бізнес-питання: як змінюється виторг від місяця до місяця і скільки зароблено наростаючим підсумком?
async function revenueByMonth(db) {
  const { rows } = await db.raw(`
    WITH monthly AS (
        SELECT DATE_TRUNC('month', p.paid_at)  AS month,
               COUNT(*)                        AS payments_count,
               COUNT(DISTINCT b.customer_id)   AS customers_count,
               SUM(p.amount)                   AS revenue
        FROM payments p
        JOIN bookings b ON b.booking_id = p.booking_id
        GROUP BY DATE_TRUNC('month', p.paid_at)
    )
    SELECT to_char(month, 'YYYY-MM')                AS month,
           payments_count,
           customers_count,
           revenue,
           LAG(revenue) OVER (ORDER BY month)       AS prev_revenue,
           ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY month))
                 / NULLIF(LAG(revenue) OVER (ORDER BY month), 0), 1) AS growth_pct,
           SUM(revenue) OVER (ORDER BY month)       AS cumulative_revenue
    FROM monthly
    ORDER BY month
  `);
  return rows;
}

// Найкращі клієнти за сумою оплачених квитків.
// Бізнес-питання: хто наші найцінніші клієнти і яку частку виторгу вони дають?
async function topCustomers(db, { limit }) {
  const { rows } = await db.raw(
    `
    WITH customer_stats AS (
        SELECT c.customer_id,
               c.first_name || ' ' || c.last_name   AS customer,
               c.email,
               COUNT(DISTINCT b.booking_id)         AS paid_bookings,
               COUNT(t.ticket_id)                   AS tickets,
               SUM(t.price)                         AS spent,
               MAX(p.paid_at)                       AS last_purchase
        FROM customers c
        JOIN bookings b ON b.customer_id = c.customer_id AND b.status = 'paid'
        JOIN payments p ON p.booking_id = b.booking_id
        JOIN tickets  t ON t.booking_id = b.booking_id
        GROUP BY c.customer_id, c.first_name, c.last_name, c.email
    )
    SELECT RANK() OVER (ORDER BY spent DESC)               AS rank,
           customer,
           email,
           paid_bookings,
           tickets,
           spent,
           ROUND(100.0 * spent / SUM(spent) OVER (), 1)    AS share_pct,
           last_purchase,
           CASE
               WHEN paid_bookings >= 3 OR spent >= 1000 THEN 'VIP'
               WHEN paid_bookings = 2                   THEN 'постійний'
               ELSE 'разовий'
           END                                             AS segment
    FROM customer_stats
    ORDER BY rank, customer
    LIMIT ?
    `,
    [limit],
  );
  return rows;
}

module.exports = { revenueByMonth, topCustomers };
