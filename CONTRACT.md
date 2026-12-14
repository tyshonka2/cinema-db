# Контракт схеми БД: Кінотеатр

Тема: система бронювання квитків у кінотеатрі.

Цей файл - домовленість між Дашою і Лізою. Усі лаби й курсова пишуться за ним, тому кожна може працювати незалежно.
**Назви таблиць і колонок змінюємо тільки за згодою обох** (і одразу правимо цей файл).

---

## Частина Даші: каталог і розклад

### `genres` - жанри
| Колонка | Тип | Обмеження |
|---|---|---|
| genre_id | SERIAL | PK |
| name | VARCHAR(50) | NOT NULL, UNIQUE |

### `movies` - фільми
| Колонка | Тип | Обмеження |
|---|---|---|
| movie_id | SERIAL | PK |
| title | VARCHAR(200) | NOT NULL |
| description | TEXT | може бути NULL |
| duration_min | INTEGER | NOT NULL, CHECK 30..300 |
| age_rating | VARCHAR(3) | NOT NULL, CHECK in ('0+', '6+', '12+', '16+', '18+') |
| release_date | DATE | може бути NULL |
| deleted_at | TIMESTAMP | NULL = фільм у прокаті (soft delete) |

### `movie_genres` - зв'язок фільм-жанр (M:N)
| Колонка | Тип | Обмеження |
|---|---|---|
| movie_id | INTEGER | FK -> movies, ON DELETE CASCADE |
| genre_id | INTEGER | FK -> genres, ON DELETE CASCADE |
| | | PK (movie_id, genre_id) |

### `halls` - зали
| Колонка | Тип | Обмеження |
|---|---|---|
| hall_id | SERIAL | PK |
| name | VARCHAR(50) | NOT NULL, UNIQUE |
| hall_type | VARCHAR(20) | NOT NULL, DEFAULT 'standard', CHECK in ('standard', 'imax', 'vip') |

### `seats` - місця в залах
| Колонка | Тип | Обмеження |
|---|---|---|
| seat_id | SERIAL | PK |
| hall_id | INTEGER | NOT NULL, FK -> halls, ON DELETE CASCADE |
| row_number | INTEGER | NOT NULL, CHECK > 0 |
| seat_number | INTEGER | NOT NULL, CHECK > 0 |
| seat_type | VARCHAR(20) | NOT NULL, DEFAULT 'standard', CHECK in ('standard', 'vip') |
| | | UNIQUE (hall_id, row_number, seat_number) |

### `screenings` - сеанси
| Колонка | Тип | Обмеження |
|---|---|---|
| screening_id | SERIAL | PK |
| movie_id | INTEGER | NOT NULL, FK -> movies |
| hall_id | INTEGER | NOT NULL, FK -> halls |
| start_time | TIMESTAMP | NOT NULL |
| base_price | NUMERIC(8,2) | NOT NULL, CHECK > 0 |
| | | UNIQUE (hall_id, start_time) |

---

## Частина Лізи: клієнти і продажі

### `customers` - клієнти
| Колонка | Тип | Обмеження |
|---|---|---|
| customer_id | SERIAL | PK |
| first_name | VARCHAR(50) | NOT NULL |
| last_name | VARCHAR(50) | NOT NULL |
| email | VARCHAR(100) | NOT NULL, UNIQUE, CHECK містить '@' |
| phone | VARCHAR(20) | може бути NULL |
| created_at | TIMESTAMP | NOT NULL, DEFAULT now() |

### `bookings` - бронювання
| Колонка | Тип | Обмеження |
|---|---|---|
| booking_id | SERIAL | PK |
| customer_id | INTEGER | NOT NULL, FK -> customers |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending', CHECK in ('pending', 'paid', 'cancelled') |
| created_at | TIMESTAMP | NOT NULL, DEFAULT now() |
| expires_at | TIMESTAMP | NOT NULL, CHECK expires_at > created_at |

### `tickets` - квитки (одне місце на один сеанс)
| Колонка | Тип | Обмеження |
|---|---|---|
| ticket_id | SERIAL | PK |
| booking_id | INTEGER | NOT NULL, FK -> bookings, ON DELETE CASCADE |
| screening_id | INTEGER | NOT NULL, FK -> screenings |
| seat_id | INTEGER | NOT NULL, FK -> seats |
| price | NUMERIC(8,2) | NOT NULL, CHECK >= 0 |
| | | UNIQUE (screening_id, seat_id) |

### `payments` - оплати
| Колонка | Тип | Обмеження |
|---|---|---|
| payment_id | SERIAL | PK |
| booking_id | INTEGER | NOT NULL, UNIQUE, FK -> bookings |
| amount | NUMERIC(10,2) | NOT NULL, CHECK > 0 |
| method | VARCHAR(20) | NOT NULL, CHECK in ('card', 'cash', 'apple_pay', 'google_pay') |
| paid_at | TIMESTAMP | NOT NULL, DEFAULT now() |

---

## Зв'язки

| Зв'язок | Тип | Як реалізовано |
|---|---|---|
| movies - genres | M:N | таблиця `movie_genres` |
| halls - seats | 1:N | `seats.hall_id` |
| movies - screenings | 1:N | `screenings.movie_id` |
| halls - screenings | 1:N | `screenings.hall_id` |
| customers - bookings | 1:N | `bookings.customer_id` |
| bookings - tickets | 1:N | `tickets.booking_id` (каскадне видалення) |
| screenings - tickets | 1:N | `tickets.screening_id` |
| seats - tickets | 1:N | `tickets.seat_id` |
| bookings - payments | 1:1 | `payments.booking_id` UNIQUE |

**Межа між частинами** - лише таблиця `tickets`: вона посилається на `screenings` і `seats` (частина Даші).

---

## Бізнес-правила

1. Одне місце на один сеанс можна продати лише один раз (`UNIQUE (screening_id, seat_id)`).
2. Місце в квитку має належати залу, в якому йде сеанс (перевіряє застосунок).
3. Сеанси в одному залі не можуть перетинатися за часом з урахуванням тривалості фільму (перевіряє застосунок).
4. Бронь у статусі `pending` діє 15 хвилин (`expires_at`). Неоплачені прострочені броні видаляються разом із квитками.
5. На одну бронь - одна оплата. Сума оплати дорівнює сумі цін квитків броні.
6. Ціна квитка = `base_price` сеансу, для місць `vip` - `base_price * 1.5`.
7. Фільм не видаляється фізично, а знімається з прокату (`deleted_at`), щоб не зламати історію продажів.
8. Одна бронь може містити квитки на кілька сеансів (як кошик).

---

## Тестові дані (для лаби 2)

Вставляйте рядки **без явних id** - SERIAL видасть їх по порядку (1, 2, 3...). Тому `genres` з першого INSERT отримують id 1, 2, 3 і т.д., і на них можна посилатися далі.
Порядок вставки: genres -> movies -> movie_genres -> halls -> seats -> screenings -> customers -> bookings -> tickets -> payments.
