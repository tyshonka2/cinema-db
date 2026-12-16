# Схема бази даних

## ER-діаграма

![ER-діаграма](erd.png)

10 таблиць у двох частинах: **каталог і розклад** (`genres`, `movies`, `movie_genres`, `halls`, `seats`, `screenings`) і **клієнти і продажі** (`customers`, `bookings`, `tickets`, `payments`). Частини пов'язані лише через таблицю `tickets`, яка посилається на сеанс і місце.

Схема створюється міграціями `migrations/001_initial_schema.js` (таблиці і обмеження) і `migrations/002_indexes_and_versioning.js` (індекси і службові стовпці).

---

## Каталог і розклад

### Таблиця: `genres`

Призначення: довідник жанрів.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| genre_id | SERIAL | PRIMARY KEY | ідентифікатор жанру |
| name | VARCHAR(50) | NOT NULL, UNIQUE | назва жанру |

Зв'язки: багато-до-багатьох з `movies` через `movie_genres`.

### Таблиця: `movies`

Призначення: фільми, які кінотеатр показує або показував.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| movie_id | SERIAL | PRIMARY KEY | ідентифікатор фільму |
| title | VARCHAR(200) | NOT NULL | назва |
| description | TEXT | NULL | опис |
| duration_min | INTEGER | NOT NULL, CHECK 30..300 | тривалість у хвилинах |
| age_rating | VARCHAR(3) | NOT NULL, CHECK in ('0+','6+','12+','16+','18+') | віковий рейтинг |
| release_date | DATE | NULL | дата виходу |
| deleted_at | TIMESTAMP | NULL | **м'яке видалення**: дата зняття з прокату, NULL = у прокаті |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT now() | час останньої зміни |

Індекси:
- `idx_movies_active_title` на `title` **WHERE deleted_at IS NULL** - частковий індекс лише по фільмах у прокаті (пошук і сортування за назвою)

Зв'язки: один-до-багатьох з `screenings`; багато-до-багатьох з `genres`.

### Таблиця: `movie_genres`

Призначення: асоціативна таблиця зв'язку фільм-жанр (M:N).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| movie_id | INTEGER | PK, FK -> movies ON DELETE CASCADE | фільм |
| genre_id | INTEGER | PK, FK -> genres ON DELETE CASCADE | жанр |

Складений первинний ключ `(movie_id, genre_id)`: пара не повторюється.

### Таблиця: `halls`

Призначення: кінозали.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| hall_id | SERIAL | PRIMARY KEY | ідентифікатор залу |
| name | VARCHAR(50) | NOT NULL, UNIQUE | назва |
| hall_type | VARCHAR(20) | NOT NULL, DEFAULT 'standard', CHECK in ('standard','imax','vip') | тип залу |

Зв'язки: один-до-багатьох з `seats` і `screenings`.

### Таблиця: `seats`

Призначення: місця в залах.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| seat_id | SERIAL | PRIMARY KEY | ідентифікатор місця |
| hall_id | INTEGER | NOT NULL, FK -> halls ON DELETE CASCADE | зал |
| row_number | INTEGER | NOT NULL, CHECK > 0 | ряд |
| seat_number | INTEGER | NOT NULL, CHECK > 0 | номер місця в ряду |
| seat_type | VARCHAR(20) | NOT NULL, DEFAULT 'standard', CHECK in ('standard','vip') | тип місця |

Обмеження: `UNIQUE (hall_id, row_number, seat_number)` - у залі немає двох однакових місць. Цей унікальний індекс також прискорює пошук місць залу.

### Таблиця: `screenings`

Призначення: сеанси (показ фільму в залі в певний час).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| screening_id | SERIAL | PRIMARY KEY | ідентифікатор сеансу |
| movie_id | INTEGER | NOT NULL, FK -> movies | фільм |
| hall_id | INTEGER | NOT NULL, FK -> halls | зал |
| start_time | TIMESTAMP | NOT NULL | початок |
| base_price | NUMERIC(8,2) | NOT NULL, CHECK > 0 | базова ціна квитка |
| version | INTEGER | NOT NULL, DEFAULT 1, CHECK > 0 | **оптимістичне блокування**: збільшується при кожному оновленні |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT now() | час останньої зміни |

Обмеження: `UNIQUE (hall_id, start_time)` - у залі не можуть початися два сеанси одночасно. Повну перевірку перетину інтервалів з урахуванням тривалості фільму виконує застосунок (див. `docs/queries.md`).

Індекси:
- `idx_screenings_start_time` на `start_time` - розклад на дату, сортування за часом
- `idx_screenings_movie_id` на `movie_id` - сеанси фільму (перевірка перед зняттям з прокату, JOIN)
- унікальний індекс `(hall_id, start_time)` - перевірка зайнятості залу

---

## Клієнти і продажі

### Таблиця: `customers`

Призначення: клієнти кінотеатру.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| customer_id | SERIAL | PRIMARY KEY | ідентифікатор клієнта |
| first_name | VARCHAR(50) | NOT NULL | ім'я |
| last_name | VARCHAR(50) | NOT NULL | прізвище |
| email | VARCHAR(100) | NOT NULL, UNIQUE, CHECK містить '@' | email |
| phone | VARCHAR(20) | NULL | телефон |
| created_at | TIMESTAMP | NOT NULL, DEFAULT now() | дата реєстрації |

Зв'язки: один-до-багатьох з `bookings`.

### Таблиця: `bookings`

Призначення: бронювання (замовлення), що об'єднує квитки клієнта.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| booking_id | SERIAL | PRIMARY KEY | ідентифікатор бронювання |
| customer_id | INTEGER | NOT NULL, FK -> customers | клієнт |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending', CHECK in ('pending','paid','cancelled') | статус |
| created_at | TIMESTAMP | NOT NULL, DEFAULT now() | час створення |
| expires_at | TIMESTAMP | NOT NULL, CHECK expires_at > created_at | до коли бронювання треба оплатити |
| updated_at | TIMESTAMP | NOT NULL, DEFAULT now() | час останньої зміни |

Індекси:
- `idx_bookings_customer_created` на `(customer_id, created_at DESC)` - бронювання клієнта від нових до старих
- `idx_bookings_pending_expires` на `expires_at` **WHERE status = 'pending'** - частковий індекс для очищення прострочених бронювань

Зв'язки: один-до-багатьох з `tickets`, один-до-одного з `payments`.

### Таблиця: `tickets`

Призначення: квиток = одне місце на один сеанс у складі бронювання.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| ticket_id | SERIAL | PRIMARY KEY | ідентифікатор квитка |
| booking_id | INTEGER | NOT NULL, FK -> bookings ON DELETE CASCADE | бронювання |
| screening_id | INTEGER | NOT NULL, FK -> screenings | сеанс |
| seat_id | INTEGER | NOT NULL, FK -> seats | місце |
| price | NUMERIC(8,2) | NOT NULL, CHECK >= 0 | ціна квитка |

Обмеження: `UNIQUE (screening_id, seat_id)` - **одне місце на сеанс можна продати лише раз**. Це гарантує база навіть при одночасних бронюваннях.

Індекси:
- `idx_tickets_booking_id` на `booking_id` - квитки бронювання, каскадне видалення
- унікальний індекс `(screening_id, seat_id)` - зайняті місця сеансу

### Таблиця: `payments`

Призначення: оплати бронювань.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| payment_id | SERIAL | PRIMARY KEY | ідентифікатор оплати |
| booking_id | INTEGER | NOT NULL, UNIQUE, FK -> bookings | бронювання (одна оплата на бронювання) |
| amount | NUMERIC(10,2) | NOT NULL, CHECK > 0 | сума |
| method | VARCHAR(20) | NOT NULL, CHECK in ('card','cash','apple_pay','google_pay') | спосіб оплати |
| paid_at | TIMESTAMP | NOT NULL, DEFAULT now() | час оплати |

---

## Рішення щодо дизайну

### Чому така структура

Схема спроєктована в лабораторних роботах 1-5 від ER-діаграми і нормалізована до 3НФ (у лабораторній 5 показано перехід від ненормалізованих таблиць `screenings_flat` і `sales_flat`). Кожен факт зберігається один раз: тривалість фільму в `movies`, тип залу в `halls`, ціна конкретного квитка в `tickets`.

### Рівень нормалізації

- **1НФ:** усі значення атомарні (жанри фільму - окремі рядки `movie_genres`, а не список у тексті).
- **2НФ:** у таблицях зі складеним ключем (`movie_genres`) немає неключових атрибутів, у решти ключ простий.
- **3НФ:** немає транзитивних залежностей: властивості фільму і залу винесені з сеансу в окремі таблиці.

### Компроміси

- **`tickets.price`** дублює інформацію, яку можна обчислити з `base_price` сеансу і типу місця. Ціну зберігаємо свідомо: якщо ціну сеансу змінять, уже продані квитки повинні зберегти ціну на момент покупки. Це історичний факт, а не похідне значення, тому 3НФ не порушується.
- **`tickets.screening_id`** зберігається в квитку, а не в бронюванні: так одним бронюванням можна купити квитки на різні сеанси, а обмеження `UNIQUE (screening_id, seat_id)` діє прямо на рівні бази.
- **Правила, які не виражаються простим обмеженням**, перевіряє застосунок: сеанси в залі не перетинаються з урахуванням тривалості фільму; місце квитка належить залу сеансу. Для захисту від одночасних запитів застосунок блокує рядок залу (`SELECT ... FOR UPDATE`).
- **М'яке видалення фільмів** (`deleted_at`): фізичне видалення зламало б історію продажів (квитки посилаються на сеанси, сеанси на фільми). Знятий фільм не показується в пошуку і розкладі, але залишається в аналітиці.
- **`TIMESTAMP` без часового поясу**: кінотеатр працює в одному місті, і час сеансу завжди місцевий. Застосунок повертає час рядком, щоб він не зсувався через часовий пояс сервера.
- **`NUMERIC` для грошей** замість `REAL`/`FLOAT`: точні суми без помилок округлення.

### Стратегія індексування

- Первинні ключі і `UNIQUE` автоматично створюють індекси.
- Окремі індекси додано для **найчастіших запитів**: розклад за часом (`start_time`), сеанси фільму (`movie_id`), квитки бронювання (`booking_id`), бронювання клієнта (`customer_id, created_at`).
- **Часткові індекси** (`WHERE deleted_at IS NULL`, `WHERE status = 'pending'`) менші за повні і покривають лише рядки, які реально шукаються: фільми в прокаті і неоплачені бронювання.
- Індексів на рідко фільтровані стовпці (наприклад, `hall_type`, `seat_type`) немає: таблиці залів і місць малі, і зайві індекси лише сповільнювали б вставки.

### Блокування

- **Оптимістичне** (`screenings.version`): перенесення сеансу. Конфлікти рідкісні (сеанс редагує адміністратор), тому замість блокування рядка перевіряємо версію при `UPDATE`.
- **Песимістичне** (`SELECT ... FOR UPDATE`): створення і перенесення сеансів блокують рядок залу, зняття фільму з прокату блокує рядок фільму. Тут перевірка і зміна мають статися без втручання інших транзакцій.
