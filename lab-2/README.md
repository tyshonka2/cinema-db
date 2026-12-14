# Лаба 2: ER-діаграма -> схема PostgreSQL

Умова: [lab_2.md](https://github.com/ZheniaTrochun/db-intro-course/blob/master/labs/2%20-%20DDL/lab_2.md)

**Суть:** перетворити ER-діаграму на `CREATE TABLE` з PK, FK, NOT NULL, UNIQUE, CHECK, DEFAULT і заповнити кожну таблицю 3-5 рядками.

## Даша -> `01_schema.sql` (готово)
- Усі 10 таблиць з обмеженнями за [CONTRACT.md](../CONTRACT.md). Перевірено в PostgreSQL 16.
- Зробити скріншот pgAdmin зі списком таблиць (Schemas -> public -> Tables).

## Ліза -> `02_seed.sql` + `tables.md`
- `INSERT` для **всіх 10 таблиць**, у кожній мінімум 3-5 рядків. Порядок і правило про id - у кінці [CONTRACT.md](../CONTRACT.md).
- Дані мають бути осмисленими і цікавими для лаб 3-4: кілька фільмів різних жанрів, 3 зали різних типів, по 10-20 місць у залі (можна через `generate_series`), сеанси на різні дні й місяці, кілька клієнтів, броні в різних статусах, квитки, оплати різними способами.
- Перевірити: `docker compose down -v && docker compose up -d`, далі в pgAdmin `SELECT * FROM <таблиця>` для кожної - скріншоти.
- `tables.md`: кожна таблиця - її колонки, ключі, важливі обмеження й пояснення (наприклад, "`tickets.screening_id` - FK на `screenings`, а пара (screening_id, seat_id) унікальна, щоб місце не продали двічі").

Підказка для місць:
```sql
INSERT INTO seats (hall_id, row_number, seat_number, seat_type)
SELECT 1, r, s, CASE WHEN r = 5 THEN 'vip' ELSE 'standard' END
FROM generate_series(1, 5) AS r, generate_series(1, 4) AS s;
```

## Звіт (`report.md`, збирає Даша)
1. SQL-скрипти (`01_schema.sql`, `02_seed.sql`)
2. Опис схеми (з `tables.md`)
3. Скріншоти таблиць і `SELECT *`
