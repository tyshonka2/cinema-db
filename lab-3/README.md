# Лаба 3: Маніпулювання даними (OLTP)

Умова: [lab_3.md](https://github.com/ZheniaTrochun/db-intro-course/blob/master/labs/3%20-%20OLTP/lab_3.md)

**Суть:** прості запити до своєї бази: `SELECT` з `WHERE` і конкретними колонками, `INSERT`, `UPDATE ... SET ... WHERE`, `DELETE ... WHERE`. До кожного запиту - мета, очікуваний результат і чи вдалося.

Кожна пише запити **для своїх таблиць**. Мінімум на кожну: 3 SELECT, 2 INSERT, 2 UPDATE, 2 DELETE.

## Даша -> `dasha.sql` + свій розділ у `queries.md`
Таблиці: `genres`, `movies`, `movie_genres`, `halls`, `seats`, `screenings`.
Ідеї: сеанси на певну дату; фільми з рейтингом 16+; додати новий фільм і прив'язати жанр; підняти ціну всіх вечірніх сеансів на 10%; зняти фільм з прокату (`UPDATE movies SET deleted_at = now()`); видалити сеанс, на який немає квитків.

## Ліза -> `liza.sql` + свій розділ у `queries.md`
Таблиці: `customers`, `bookings`, `tickets`, `payments`.
Ідеї: усі броні клієнта; неоплачені броні; додати клієнта і бронь; змінити статус броні на `paid`; змінити телефон клієнта; видалити прострочені `pending` броні (квитки видаляться каскадно).

## Поради
- Перед `UPDATE`/`DELETE` спочатку виконай `SELECT` з тим самим `WHERE`.
- Щоб `DELETE` не зіпсував дані для наступних лаб, загорни його в транзакцію:
  ```sql
  BEGIN;
  DELETE FROM bookings WHERE status = 'pending' AND expires_at < now();
  SELECT * FROM bookings;  -- подивитись результат
  ROLLBACK;                -- повернути як було
  ```
- Скріншоти результатів з pgAdmin кидай у папку `screenshots/`.

## Звіт (`report.md`, збирає Ліза)
Обидва `.sql` + `queries.md` (опис кожного запиту) + скріншоти.
