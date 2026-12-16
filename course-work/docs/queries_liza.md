# Запити і сценарії: частина Лізи (клієнти і продажі)

Таблиці: `customers`, `bookings`, `tickets`, `payments`.
Код: `src/services/bookingService.js`, `src/services/salesAnalyticsService.js`, `src/repositories/bookingRepository.js`, `src/repositories/salesAnalyticsRepository.js`, `src/routes/sales.js`, `src/routes/salesAnalytics.js`, `src/validation/salesValidators.js`.

Приклади виводу отримано на демо-даних (`npm run seed`).

---

## Сценарій створення: бронювання кількох місць

**Код:** `bookingService.createBooking`, `POST /bookings`

```json
{ "customerId": 2, "screeningId": 6, "seatIds": [3, 13] }
```

Створює бронювання і квитки на всі місця **в одній транзакції**. Будь-яка помилка викликає `ROLLBACK`: у базі не залишається ні бронювання без квитків, ні частини квитків.

Кроки:
1. **Валідація до бази** (`src/validation/salesValidators.js`): `customerId`, `screeningId` - додатні цілі; `seatIds` - від 1 до 10 різних id.
2. Клієнт існує (`404`).
3. Сеанс існує (`404`), ще не почався і фільм не знято з прокату (`409`). Рядок сеансу читається з блокуванням `FOR SHARE`:
   ```sql
   SELECT s.screening_id, s.hall_id, s.start_time, s.base_price, m.title,
          m.deleted_at AS movie_deleted_at,
          s.start_time > LOCALTIMESTAMP AS is_future
   FROM screenings AS s
   INNER JOIN movies AS m ON m.movie_id = s.movie_id
   WHERE s.screening_id = 6
   FOR SHARE OF s;
   ```
   `FOR SHARE` - спільне блокування: інші бронювання на цей сеанс виконуються паралельно, але ніхто не перенесе сеанс в інший зал, поки бронювання не завершилось (інакше квитки опинились би на місцях чужого залу).
4. Усі місця належать **залу цього сеансу** (`400` зі списком неправильних місць).
5. Місця ще не зайняті на цей сеанс (`409` зі списком зайнятих).
6. `INSERT INTO bookings` зі статусом `pending` і `expires_at = LOCALTIMESTAMP + INTERVAL '15 minutes'`.
7. `INSERT INTO tickets` для кожного місця. Ціна: `base_price` сеансу, для VIP-місць `base_price * 1.5`. Рахується в копійках цілими числами, щоб уникнути помилок округлення (`99.99 * 1.5` дає 149.99, а не 149.98).
8. Повертається бронювання з квитками (фільм, час, ряд, місце, ціна) і загальною сумою.

**Гонка за одне місце.** Якщо двоє клієнтів одночасно бронюють те саме місце, обидва можуть пройти перевірку з кроку 5. Але другий `INSERT` у `tickets` порушить обмеження `UNIQUE (screening_id, seat_id)`, `mapDbError` перетворить помилку на `409`, і транзакція другого клієнта відкотиться повністю (тест `bookingCreation.test.js`).

Приклад відповіді `201`:
```json
{
  "booking_id": 6, "customer_id": 2, "status": "pending",
  "created_at": "2026-12-15 23:35:43", "expires_at": "2026-12-15 23:50:43",
  "total": 425,
  "tickets": [
    { "seat_id": 3,  "row_number": 1, "seat_number": 3, "seat_type": "standard", "price": 170, "title": "Інтерстеллар", "start_time": "2026-12-18 19:00:00" },
    { "seat_id": 13, "row_number": 3, "seat_number": 3, "seat_type": "vip",      "price": 255, "title": "Інтерстеллар", "start_time": "2026-12-18 19:00:00" }
  ],
  "payment": null
}
```

Повторна спроба забронювати місце 13: `409 {"error": "Місця вже зайняті: 13", "details": {"takenSeatIds": [13]}}`.

## Сценарій оновлення: оплата бронювання (песимістичне блокування)

**Код:** `bookingService.payBooking`, `POST /bookings/:id/pay` з тілом `{ "method": "card" }`

В одній транзакції:
1. `method` - один з `card`, `cash`, `apple_pay`, `google_pay` (`400`).
2. **Песимістичне блокування** рядка бронювання:
   ```sql
   SELECT *, expires_at > LOCALTIMESTAMP AS is_active
   FROM bookings
   WHERE booking_id = 6
   FOR UPDATE;
   ```
   Якщо інша транзакція вже заблокувала цей рядок (наприклад, друга оплата того самого бронювання), запит чекає, поки вона завершиться.
3. Перевірка поточного стану: бронювання існує (`404`), не оплачене (`409`), не скасоване (`409`), час на оплату не минув (`409`), у ньому є квитки (`409`).
4. Сума = `SUM(price)` квитків бронювання.
5. `INSERT INTO payments`; `UPDATE bookings SET status = 'paid', updated_at = now() WHERE booking_id = ? AND status = 'pending'`.

**Чому саме песимістичне блокування.** Оплата - операція з грошима, яку не можна повторити двічі. З `FOR UPDATE` друга одночасна оплата чекає першу, а потім бачить статус `paid` і отримує `409`. Обмеження `UNIQUE (booking_id)` у `payments` - додатковий захист на рівні бази. Тест `bookingPayment.test.js` запускає дві оплати одночасно і перевіряє, що оплата одна.

Приклад: перша оплата повертає `200` зі статусом `paid` і `payment: { "amount": 425, "method": "card" }`; повторна - `409 {"error": "Бронювання 6 вже оплачено"}`.

## Сценарій видалення: прострочені бронювання (фізичне видалення)

**Код:** `bookingService.deleteExpiredBookings`, `DELETE /bookings/expired`

```sql
-- скільки квитків буде видалено (для відповіді)
SELECT COUNT(*) FROM tickets
WHERE booking_id IN (SELECT booking_id FROM bookings
                     WHERE status = 'pending' AND expires_at < LOCALTIMESTAMP);

DELETE FROM bookings
WHERE status = 'pending' AND expires_at < LOCALTIMESTAMP
RETURNING booking_id;
```

Неоплачене бронювання, час оплати якого минув, займає місця, які могли б купити інші. Тут доречне **фізичне** видалення: таке бронювання не має історичної цінності (грошей не було). Квитки видаляються **каскадно** (`tickets.booking_id ... ON DELETE CASCADE`), і місця знову з'являються у вільних. Оплачені бронювання не зачіпаються незалежно від `expires_at`. Частковий індекс `idx_bookings_pending_expires` прискорює пошук прострочених бронювань.

Приклад відповіді на демо-даних: `{"deleted_bookings": 1, "deleted_tickets": 1, "booking_ids": [3]}`.

---

## Простий запит 1: бронювання клієнта

**Код:** `bookingRepository.customerBookings`, `GET /customers/1/bookings?status=paid&limit=20&offset=0`

```sql
SELECT b.booking_id, b.status, b.created_at, b.expires_at,
       COUNT(t.ticket_id)        AS tickets_count,
       COALESCE(SUM(t.price), 0) AS total
FROM bookings AS b
LEFT JOIN tickets AS t ON t.booking_id = b.booking_id
WHERE b.customer_id = 1
  AND b.status = 'paid'
GROUP BY b.booking_id
ORDER BY b.created_at DESC, b.booking_id DESC
LIMIT 20 OFFSET 0;
```

Пояснення: історія бронювань клієнта від нових до старих з кількістю квитків і сумою в кожному. `LEFT JOIN` залишає і бронювання без квитків. Фільтр за статусом необов'язковий. Окремий `COUNT(*)` повертає `total` для пагінації. Запит використовує індекс `idx_bookings_customer_created (customer_id, created_at DESC)`.

Приклад:
```json
{ "customer_id": 1, "total": 1,
  "items": [ { "booking_id": 1, "status": "paid", "created_at": "2026-12-10 10:00:00",
               "expires_at": "2026-12-10 10:15:00", "tickets_count": 2, "total": 300 } ],
  "limit": 20, "offset": 0 }
```

## Простий запит 2: вільні місця сеансу

**Код:** `bookingRepository.freeSeats`, `GET /screenings/6/free-seats`

```sql
SELECT se.seat_id, se.row_number, se.seat_number, se.seat_type
FROM seats AS se
LEFT JOIN tickets AS t
       ON t.seat_id = se.seat_id
      AND t.screening_id = 6
WHERE se.hall_id = 1          -- зал сеансу 6
  AND t.ticket_id IS NULL
ORDER BY se.row_number, se.seat_number;
```

Пояснення: класичний шаблон "анти-з'єднання": `LEFT JOIN` квитків саме цього сеансу (умова на `screening_id` стоїть в `ON`, а не у `WHERE`, інакше `LEFT JOIN` перетворився б на `INNER`), а `WHERE t.ticket_id IS NULL` залишає місця без квитка. Місця з неоплачених бронювань теж вважаються зайнятими. До кожного місця застосунок додає ціну (VIP x1.5).

Приклад (фрагмент): `{"screening_id": 6, "start_time": "2026-12-18 19:00:00", "free_count": 15, "seats": [{"seat_id": 1, "row_number": 1, "seat_number": 1, "seat_type": "standard", "price": 170}, ...]}`

---

## Аналітичний запит 1: виторг за місяцями

**Код:** `salesAnalyticsRepository.revenueByMonth`, `GET /analytics/revenue-by-month`

**Бізнес-питання:** як змінюється виторг від місяця до місяця, скільки клієнтів платить і скільки зароблено наростаючим підсумком?

```sql
WITH monthly AS (
    SELECT DATE_TRUNC('month', p.paid_at)  AS month,
           COUNT(*)                        AS payments_count,
           COUNT(DISTINCT b.customer_id)   AS customers_count,
           SUM(p.amount)                   AS revenue
    FROM payments p
    JOIN bookings b ON b.booking_id = p.booking_id
    GROUP BY DATE_TRUNC('month', p.paid_at)
)
SELECT to_char(month, 'YYYY-MM')           AS month,
       payments_count,
       customers_count,
       revenue,
       LAG(revenue) OVER (ORDER BY month)  AS prev_revenue,
       ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY month))
             / NULLIF(LAG(revenue) OVER (ORDER BY month), 0), 1) AS growth_pct,
       SUM(revenue) OVER (ORDER BY month)  AS cumulative_revenue
FROM monthly
ORDER BY month;
```

Пояснення:
- CTE `monthly` групує оплати за місяцем (`DATE_TRUNC`) і рахує суму, кількість оплат і **різних** клієнтів (`COUNT(DISTINCT ...)`);
- `LAG(revenue) OVER (ORDER BY month)` бере виторг попереднього місяця, з нього рахується приріст у відсотках; `NULLIF` захищає від ділення на нуль, для першого місяця приріст `NULL`;
- `SUM(revenue) OVER (ORDER BY month)` - наростаючий підсумок.

Приклад виводу (на тестових даних з `test/helpers/fixtures.js`, де оплати є у двох різних місяцях):

| month | payments_count | customers_count | revenue | prev_revenue | growth_pct | cumulative_revenue |
|---|---|---|---|---|---|---|
| 2019-12 | 1 | 1 | 200 | NULL | NULL | 200 |
| 2029-12 | 1 | 1 | 300 | 200 | 50.0 | 500 |

На демо-даних усі оплати в одному місяці: `2026-12`, 3 оплати, 3 клієнти, 940 грн.

## Аналітичний запит 2: найкращі клієнти

**Код:** `salesAnalyticsRepository.topCustomers`, `GET /analytics/top-customers?limit=5`

**Бізнес-питання:** хто наші найцінніші клієнти, яку частку виторгу вони дають і до якого сегмента належать (для програми лояльності)?

```sql
WITH customer_stats AS (
    SELECT c.customer_id,
           c.first_name || ' ' || c.last_name  AS customer,
           c.email,
           COUNT(DISTINCT b.booking_id)        AS paid_bookings,
           COUNT(t.ticket_id)                  AS tickets,
           SUM(t.price)                        AS spent,
           MAX(p.paid_at)                      AS last_purchase
    FROM customers c
    JOIN bookings b ON b.customer_id = c.customer_id AND b.status = 'paid'
    JOIN payments p ON p.booking_id = b.booking_id
    JOIN tickets  t ON t.booking_id = b.booking_id
    GROUP BY c.customer_id, c.first_name, c.last_name, c.email
)
SELECT RANK() OVER (ORDER BY spent DESC)             AS rank,
       customer, email, paid_bookings, tickets, spent,
       ROUND(100.0 * spent / SUM(spent) OVER (), 1)  AS share_pct,
       last_purchase,
       CASE
           WHEN paid_bookings >= 3 OR spent >= 1000 THEN 'VIP'
           WHEN paid_bookings = 2                   THEN 'постійний'
           ELSE 'разовий'
       END                                           AS segment
FROM customer_stats
ORDER BY rank, customer
LIMIT 5;
```

Пояснення:
- CTE `customer_stats` з'єднує 4 таблиці і рахує для кожного клієнта лише **оплачені** бронювання; `COUNT(DISTINCT b.booking_id)`, бо після з'єднання з квитками одне бронювання дає кілька рядків;
- `RANK() OVER (ORDER BY spent DESC)` - місце в рейтингу (однакова сума = однакове місце);
- `SUM(spent) OVER ()` без `PARTITION BY` - загальна сума по всіх клієнтах, з неї частка кожного;
- `CASE` розподіляє клієнтів на сегменти.

Приклад виводу:

| rank | customer | paid_bookings | tickets | spent | share_pct | last_purchase | segment |
|---|---|---|---|---|---|---|---|
| 1 | Андрій Шевченко | 1 | 2 | 360 | 38.3 | 2026-12-11 12:05 | разовий |
| 2 | Олена Коваленко | 1 | 2 | 300 | 31.9 | 2026-12-10 10:05 | разовий |
| 3 | Софія Ткаченко | 1 | 2 | 280 | 29.8 | 2026-12-13 16:05 | разовий |

---

## Тести

| Файл | Що перевіряє |
|---|---|
| `test/integration/bookingCreation.test.js` | бронювання, ціни VIP, 15 хвилин на оплату, усі помилки, відкат транзакції, гонка двох клієнтів за одне місце |
| `test/integration/bookingPayment.test.js` | оплата, повторна/прострочена/скасована оплата, бронювання без квитків, дві одночасні оплати |
| `test/integration/bookingCleanup.test.js` | видалення прострочених бронювань, каскад на квитки, звільнення місць, оплачені не зачіпаються |
| `test/integration/salesQueries.test.js` | бронювання клієнта (сортування, фільтр, пагінація), вільні місця |
| `test/integration/salesAnalytics.test.js` | точні числа аналітики: виторг, приріст, наростаючий підсумок, рейтинг, частки, сегменти |
| `test/integration/salesApi.test.js` | HTTP-статуси всіх маршрутів Лізи |
| `test/unit/salesValidators.test.js` | валідація і розрахунок ціни квитка (без бази) |
