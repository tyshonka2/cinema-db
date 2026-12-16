# Запити і сценарії

Усі запити будуються через Knex: значення передаються параметрами (`?`), тому SQL-ін'єкції неможливі. Нижче наведено SQL, який генерує Knex (з підставленими прикладами значень), або сирий SQL для аналітики.

Приклади виводу отримано на демо-даних (`npm run seed`).

---

# Частина Даші: каталог і розклад

## Сценарій створення: фільм з жанрами і розкладом

**Код:** `src/services/movieService.js` -> `createMovieWithSchedule`, `POST /movies`

Додає фільм, нові жанри, зв'язки фільм-жанр і сеанси **в одній транзакції**. Будь-яка помилка викликає `ROLLBACK`, і в базі не залишається частково створених даних.

Кроки:
1. **Валідація до бази** (`src/validation/validators.js`): назва, тривалість 30-300, рейтинг, формат дат і цін, непорожній список жанрів; сеанси з одного запиту не перетинаються між собою.
2. `SELECT ... FROM halls WHERE hall_id IN (...) FOR UPDATE` - **блокування залів**, щоб паралельний запит не зайняв той самий час між перевіркою і вставкою. Неіснуючий зал -> `404`.
3. Перевірка дубліката: фільм з такою самою назвою і датою виходу вже у прокаті -> `409`.
4. Для кожного сеансу: час у майбутньому (`> LOCALTIMESTAMP`) і немає перетину з іншими сеансами залу:
   ```sql
   SELECT s.screening_id, s.start_time, m.title
   FROM screenings AS s
   JOIN movies AS m ON m.movie_id = s.movie_id
   WHERE s.hall_id = 2
     AND s.start_time < '2026-12-24 19:00:00'::timestamp + make_interval(mins => 100)
     AND s.start_time + make_interval(mins => m.duration_min) > '2026-12-24 19:00:00'::timestamp;
   ```
   Два інтервали перетинаються, якщо кожен починається раніше, ніж закінчується інший. Тривалість існуючого сеансу береться з його фільму.
5. `INSERT INTO movies` -> `INSERT INTO genres ... ON CONFLICT (name) DO NOTHING` (лише відсутні жанри, без урахування регістру) -> `INSERT INTO movie_genres` -> `INSERT INTO screenings`.
6. Повертається повна сутність: фільм + жанри + сеанси з назвами залів.

Помилки бази (UNIQUE, FK, CHECK) перетворюються на зрозумілі відповіді `400`/`409` функцією `mapDbError` (`src/errors.js`).

## Сценарій оновлення: перенесення сеансу (оптимістичне блокування)

**Код:** `src/services/screeningService.js` -> `rescheduleScreening`, `PATCH /screenings/:id`

Клієнт передає `version`, яку бачив при читанні сеансу. Оновлення виконується з умовою на версію:

```sql
UPDATE screenings
SET start_time = '2026-12-24 09:00:00',
    hall_id    = 2,
    version    = version + 1,
    updated_at = CURRENT_TIMESTAMP
WHERE screening_id = 11
  AND version = 1
RETURNING *;
```

Якщо за цей час сеанс уже змінив інший адміністратор, `version` у базі більша, `UPDATE` не змінює жодного рядка, і API повертає `409` з поточною версією. Так вирішується **race condition**: з двох одночасних запитів з однією версією успішний лише один (перевірено тестом `screeningReschedule.test.js`).

Перевірки поточного стану перед оновленням:
- сеанс існує (`404`) і ще не почався (`409`);
- фільм не знято з прокату (`409`);
- новий час у майбутньому (`400`);
- змінити зал можна лише для сеансу без проданих квитків, бо квитки прив'язані до конкретних місць залу (`409`);
- у цільовому залі немає перетину з іншим сеансом (той самий запит, що й при створенні, з `screening_id <> поточний`); цільовий зал блокується `FOR UPDATE`.

## Сценарій видалення: зняття фільму з прокату (м'яке видалення)

**Код:** `src/services/movieService.js` -> `softDeleteMovie`, `DELETE /movies/:id`

В одній транзакції:
1. `SELECT * FROM movies WHERE movie_id = ? FOR UPDATE` - **песимістичне блокування** фільму.
2. Якщо на **майбутні** сеанси фільму вже є квитки (навіть неоплачені бронювання) -> `409`, нічого не змінюється.
3. Очищення: фізично видаляються майбутні сеанси фільму без квитків, бо вони вже не відбудуться:
   ```sql
   DELETE FROM screenings AS s
   WHERE s.movie_id = ?
     AND s.start_time > LOCALTIMESTAMP
     AND NOT EXISTS (SELECT 1 FROM tickets AS t WHERE t.screening_id = s.screening_id);
   ```
4. `UPDATE movies SET deleted_at = now(), updated_at = now() WHERE movie_id = ? AND deleted_at IS NULL`.

Минулі сеанси, квитки і зв'язки з жанрами залишаються для аналітики. Звичайні запити (пошук, розклад) фільтрують зняті фільми умовою `deleted_at IS NULL`.

---

## Простий запит 1: розклад на дату

**Код:** `screeningRepository.schedule`, `GET /screenings?date=2026-12-18&hallType=imax&limit=20&offset=0`

```sql
SELECT s.screening_id, s.start_time, s.base_price,
       m.movie_id, m.title, m.duration_min, m.age_rating,
       h.name AS hall_name, h.hall_type
FROM screenings AS s
INNER JOIN movies AS m ON m.movie_id = s.movie_id
INNER JOIN halls  AS h ON h.hall_id  = s.hall_id
WHERE m.deleted_at IS NULL
  AND s.start_time >= '2026-12-18'
  AND s.start_time <  '2026-12-18'::date + INTERVAL '1 day'
  AND h.hall_type = 'imax'
ORDER BY s.start_time ASC, s.screening_id ASC
LIMIT 20 OFFSET 0;
```

Пояснення: JOIN трьох таблиць, фільтр за датою (діапазон дня, щоб працював індекс `idx_screenings_start_time`), необов'язковий фільтр за типом залу, сортування за часом, пагінація. Окремий `COUNT(*)` з тими самими умовами повертає `total` для пагінації.

## Простий запит 2: пошук фільмів

**Код:** `movieRepository.search`, `GET /movies?search=інтер&genre=Фантастика`

```sql
SELECT m.movie_id, m.title, m.duration_min, m.age_rating, m.release_date,
       COALESCE((SELECT array_agg(g.name ORDER BY g.name)
                 FROM movie_genres mg JOIN genres g ON g.genre_id = mg.genre_id
                 WHERE mg.movie_id = m.movie_id), '{}') AS genres
FROM movies AS m
WHERE m.deleted_at IS NULL
  AND m.title ILIKE '%інтер%'
  AND EXISTS (SELECT 1
              FROM movie_genres AS mg JOIN genres AS g ON g.genre_id = mg.genre_id
              WHERE mg.movie_id = m.movie_id AND lower(g.name) = lower('Фантастика'))
ORDER BY m.title, m.movie_id
LIMIT 20 OFFSET 0;
```

Пояснення: пошук за шаблоном без урахування регістру (`ILIKE`); символи `%` і `_` у введеному тексті екрануються, тому шукаються буквально. Фільтр за жанром через `EXISTS`, щоб фільм не дублювався, якщо в нього кілька жанрів. Жанри кожного фільму збираються в масив.

---

## Аналітичний запит 1: заповнюваність залів

**Код:** `catalogAnalyticsRepository.hallOccupancy`, `GET /analytics/hall-occupancy?from=2026-12-15&to=2026-12-16`

**Бізнес-питання:** які сеанси і зали заповнюються найкраще, а які йдуть напівпорожніми? Як окремий сеанс виглядає на тлі середнього по своєму залу?

```sql
WITH hall_capacity AS (
    SELECT hall_id, COUNT(*) AS seats_total
    FROM seats
    GROUP BY hall_id
),
screening_stats AS (
    SELECT s.screening_id, s.start_time, h.hall_id, h.name AS hall_name, m.title AS movie,
           hc.seats_total,
           COUNT(t.ticket_id) AS tickets_sold,
           ROUND(100.0 * COUNT(t.ticket_id) / hc.seats_total, 1) AS occupancy_pct
    FROM screenings s
    JOIN halls h          ON h.hall_id  = s.hall_id
    JOIN movies m         ON m.movie_id = s.movie_id
    JOIN hall_capacity hc ON hc.hall_id = s.hall_id
    LEFT JOIN tickets t   ON t.screening_id = s.screening_id
    WHERE s.start_time >= '2026-12-15'::date
      AND s.start_time <  '2026-12-16'::date + INTERVAL '1 day'
    GROUP BY s.screening_id, s.start_time, h.hall_id, h.name, m.title, hc.seats_total
)
SELECT hall_name, screening_id, start_time, movie, tickets_sold, seats_total, occupancy_pct,
       ROUND(AVG(occupancy_pct) OVER (PARTITION BY hall_id), 1)       AS hall_avg_occupancy_pct,
       RANK() OVER (PARTITION BY hall_id ORDER BY occupancy_pct DESC) AS rank_in_hall
FROM screening_stats
ORDER BY hall_name, rank_in_hall, start_time;
```

Пояснення:
- CTE `hall_capacity` рахує місця в кожному залі;
- CTE `screening_stats` з'єднує 4 таблиці і рахує квитки кожного сеансу (`LEFT JOIN`, щоб порожні сеанси давали 0, а не зникали);
- віконна функція `AVG(...) OVER (PARTITION BY hall_id)` додає до кожного рядка середню заповнюваність його залу, не згортаючи рядки;
- `RANK() OVER (...)` ранжує сеанси всередині залу (однакова заповнюваність = однаковий ранг).

Приклад виводу:

| hall_name | screening_id | start_time | movie | tickets_sold | seats_total | occupancy_pct | hall_avg_occupancy_pct | rank_in_hall |
|---|---|---|---|---|---|---|---|---|
| VIP-зал | 5 | 2026-12-16 18:00 | Інтерстеллар | 1 | 15 | 6.7 | 6.7 | 1 |
| Зал 1 | 1 | 2026-12-15 10:00 | Інтерстеллар | 2 | 15 | 13.3 | 10.0 | 1 |
| Зал 1 | 2 | 2026-12-15 14:00 | Початок | 1 | 15 | 6.7 | 10.0 | 2 |
| Зал IMAX | 3 | 2026-12-15 11:00 | 1+1 | 2 | 15 | 13.3 | 13.3 | 1 |
| Зал IMAX | 4 | 2026-12-15 15:00 | Таємниця Коко | 2 | 15 | 13.3 | 13.3 | 1 |

## Аналітичний запит 2: найуспішніші фільми в кожному жанрі

**Код:** `catalogAnalyticsRepository.topMoviesByGenre`, `GET /analytics/top-movies-by-genre?limit=2`

**Бізнес-питання:** які фільми приносять найбільше виторгу в кожному жанрі і яку частку виторгу жанру дає кожен з них?

```sql
WITH movie_sales AS (
    SELECT m.movie_id, m.title,
           COUNT(t.ticket_id) FILTER (WHERE b.status = 'paid')        AS tickets_sold,
           COALESCE(SUM(t.price) FILTER (WHERE b.status = 'paid'), 0) AS revenue
    FROM movies m
    LEFT JOIN screenings s ON s.movie_id = m.movie_id
    LEFT JOIN tickets t    ON t.screening_id = s.screening_id
    LEFT JOIN bookings b   ON b.booking_id = t.booking_id
    GROUP BY m.movie_id, m.title
),
ranked AS (
    SELECT g.name AS genre, ms.title, ms.tickets_sold, ms.revenue,
           ROW_NUMBER() OVER (PARTITION BY g.genre_id ORDER BY ms.revenue DESC, ms.title) AS rank_in_genre,
           ROUND(100.0 * ms.revenue / NULLIF(SUM(ms.revenue) OVER (PARTITION BY g.genre_id), 0), 1)
               AS share_of_genre_pct
    FROM movie_sales ms
    JOIN movie_genres mg ON mg.movie_id = ms.movie_id
    JOIN genres g        ON g.genre_id  = mg.genre_id
)
SELECT genre, rank_in_genre, title, tickets_sold, revenue, share_of_genre_pct
FROM ranked
WHERE rank_in_genre <= 2
ORDER BY genre, rank_in_genre;
```

Пояснення:
- CTE `movie_sales` з'єднує 4 таблиці і рахує лише **оплачені** квитки через `FILTER (WHERE b.status = 'paid')`. Умова саме у `FILTER`, а не у `WHERE`: інакше фільм з лише неоплаченими бронюваннями зник би з результату;
- `ROW_NUMBER() OVER (PARTITION BY жанр ORDER BY виторг DESC)` нумерує фільми всередині жанру; зовнішній `WHERE rank_in_genre <= N` залишає топ-N;
- `SUM(...) OVER (PARTITION BY жанр)` дає загальний виторг жанру, з якого рахується частка фільму; `NULLIF` захищає від ділення на нуль.

Приклад виводу:

| genre | rank_in_genre | title | tickets_sold | revenue | share_of_genre_pct |
|---|---|---|---|---|---|
| Анімація | 1 | Таємниця Коко | 2 | 280 | 100.0 |
| Драма | 1 | 1+1 | 2 | 360 | 100.0 |
| Драма | 2 | Початок | 0 | 0 | 0.0 |
| Комедія | 1 | 1+1 | 2 | 360 | 100.0 |
| Пригоди | 1 | Інтерстеллар | 2 | 300 | 51.7 |
| Пригоди | 2 | Таємниця Коко | 2 | 280 | 48.3 |
| Фантастика | 1 | Інтерстеллар | 2 | 300 | 100.0 |
| Фантастика | 2 | Початок | 0 | 0 | 0.0 |

"Початок" має 0: його єдиний квиток у демо-даних належить ще не оплаченому бронюванню (`pending`).

---

# Частина Лізи: клієнти і продажі

<!-- Ліза: опис своїх сценаріїв і запитів за тим самим зразком (див. LIZA_TASKS.md):
     - сценарій створення: бронювання кількох місць
     - сценарій оновлення: оплата бронювання (песимістичне блокування)
     - сценарій видалення: видалення прострочених бронювань
     - 2 прості запити: бронювання клієнта, вільні місця сеансу
     - аналітичні запити: виторг за місяцями, найкращі клієнти -->
