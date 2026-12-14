# Лаба 5: Нормалізація

Умова: [lab_5.md](https://github.com/ZheniaTrochun/db-intro-course/blob/master/labs/5%20-%20Normalization/lab_5.md)

**Суть:** взяти погано спроєктовану таблицю (дублікати, кілька значень в одній клітинці), виписати функціональні залежності (ФЗ), визначити її поточну нормальну форму і крок за кроком довести до 1НФ -> 2НФ -> 3НФ. Наша робоча схема вже в 3НФ, тому кожна **вигадує "погану" версію** своєї частини і показує, як з неї вийшли наші таблиці.

## Даша -> розділ у `normalization.md` + `dasha_ddl.sql`
Погана таблиця `screenings_flat`:
`(screening_id, movie_title, genres, duration_min, age_rating, hall_name, hall_type, start_time, base_price)`,
де `genres = 'Action, Sci-Fi'` - кілька значень в одній клітинці.
- Порушення 1НФ: `genres` не атомарне -> винести в `movie_genres`.
- Транзитивні залежності: `movie_title -> duration_min, age_rating`, `hall_name -> hall_type` -> окремі `movies`, `halls`.
- Результат: `movies`, `genres`, `movie_genres`, `halls`, `screenings`.

## Ліза -> розділ у `normalization.md` + `liza_ddl.sql`
Погана таблиця `sales_flat`:
`(booking_id, customer_name, customer_email, customer_phone, booking_status, seats, total_price, payment_method, paid_at)`,
де `seats = 'R1S3, R1S4'` - кілька місць в одній клітинці.
- Порушення 1НФ: `seats` не атомарне -> окремий рядок на квиток (`tickets`).
- Транзитивні залежності: `customer_email -> customer_name, customer_phone` -> `customers`; дані оплати -> `payments`.
- Результат: `customers`, `bookings`, `tickets`, `payments`.

## Що має бути в кожному розділі
1. Погана таблиця з 4-5 прикладами рядків
2. Аномалії: вставки, оновлення, видалення (з прикладами)
3. **Усі** ФЗ початкової таблиці
4. Поточна нормальна форма і чому
5. Кроки 1НФ -> 2НФ -> 3НФ, на кожному кроці - таблиці з атрибутами і ключами
6. Фінальний DDL (`CREATE TABLE`) своїх таблиць у 3НФ

## Звіт (збирає Ліза)
`normalization.md` (обидва розділи) + оновлена ER-діаграма (Даша оновлює `lab-1/erd.png`, якщо щось змінилось) + обидва DDL-файли.
