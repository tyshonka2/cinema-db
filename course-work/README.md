# Кінотеатр: система бронювання квитків

Курсова робота з курсу "Вступ до баз даних" (КПІ ім. Ігоря Сікорського).

Backend для кінотеатру: каталог фільмів і жанрів, зали і місця, розклад сеансів, клієнти, бронювання квитків і оплати. Проєкт продовжує лабораторні роботи 1-6: схема бази та сама (10 таблиць у 3НФ), до неї додано індекси і службові стовпці для блокувань.

**Команда:**
- **Даша** - каталог і розклад (фільми, жанри, зали, сеанси), інфраструктура (Docker, міграції, тести)
- **Ліза** - клієнти і продажі (бронювання, квитки, оплати)

Хто що зробив: [CONTRIBUTIONS.md](CONTRIBUTIONS.md).

## Технологічний стек

| | |
|---|---|
| Мова | JavaScript, Node.js 22 |
| HTTP | Express 4 |
| SQL builder | Knex.js 3 (драйвер `pg`) |
| База даних | PostgreSQL 16 |
| Тести | Jest 29, Supertest |
| Контейнеризація | Docker Compose |

## Запуск через Docker (рекомендовано)

Потрібен [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
git clone https://github.com/tyshonka2/cinema-db.git
cd cinema-db/course-work
docker compose up -d --build
```

Піднімаються два контейнери:
- `cinema-cw-db` - PostgreSQL 16 (на комп'ютері порт **5433**, щоб не конфліктувати з базою лабораторних). При першому запуску створюються бази `cinema` і `cinema_test`.
- `cinema-cw-app` - API на http://localhost:3000. Перед стартом автоматично застосовує міграції (`knex migrate:latest`).

Заповнити базу демо-даними і перевірити, що все працює:
```bash
docker compose exec app npm run seed
curl http://localhost:3000/health
```

Зупинити: `docker compose down`. Видалити разом з даними: `docker compose down -v`.

## Запуск без контейнера застосунку (для розробки)

```bash
cp .env.example .env          # рядки підключення до бази на порту 5433
npm install
docker compose up -d db       # лише база
npm run migrate               # застосувати міграції
npm run seed                  # демо-дані
npm start                     # API на http://localhost:3000
```

## Тести

Тести працюють з окремою базою `cinema_test` і очищують її перед кожним тестом, тому робочі дані не зачіпаються.

```bash
# у Docker
docker compose exec app npm test

# або локально (після cp .env.example .env і npm install)
npm test                                                   # усі тести
npm run test:unit                                          # лише модульні
npm run test:integration                                   # лише інтеграційні
npx jest --runInBand test/integration/movieCreation.test.js  # один файл
npx jest --runInBand --coverage                            # з покриттям коду
```

## Міграції

| Файл | Що робить |
|---|---|
| `migrations/001_initial_schema.js` | 10 таблиць з PK, FK, UNIQUE, CHECK (схема з лабораторних) |
| `migrations/002_indexes_and_versioning.js` | 6 індексів, `screenings.version` для оптимістичного блокування, `updated_at` |

```bash
npm run migrate            # застосувати всі нові міграції
npm run migrate:rollback   # відкотити останню партію
```

## Структура проєкту

```
course-work/
├── docker-compose.yml        # PostgreSQL + застосунок
├── Dockerfile                # образ застосунку
├── knexfile.js               # налаштування Knex (development / test)
├── docker/init/              # SQL, що виконується при першому запуску PostgreSQL
├── migrations/               # міграції схеми
├── seeds/                    # демо-дані
├── src/
│   ├── app.js                # Express: маршрути і обробка помилок
│   ├── server.js             # запуск сервера
│   ├── db.js                 # підключення Knex
│   ├── errors.js             # класи помилок і перетворення помилок PostgreSQL
│   ├── validation/           # валідація вхідних даних (без бази)
│   ├── repositories/         # доступ до даних: SQL-запити
│   ├── services/             # бізнес-логіка: транзакції, перевірки, блокування
│   └── routes/               # HTTP-маршрути
├── test/
│   ├── helpers/              # підготовка тестової бази і фікстури
│   ├── integration/          # тести з реальною базою
│   └── unit/                 # тести без бази
└── docs/
    ├── schema.md             # схема бази, ER-діаграма, рішення
    ├── queries.md            # запити з поясненнями і прикладами виводу
    └── erd.png
```

Шари: **routes** приймає HTTP-запит і передає дані в **services**, де живе бізнес-логіка і транзакції. Services викликають **repositories**, які будують SQL. Усі значення в SQL передаються як параметри Knex, тому SQL-ін'єкції неможливі.

## API

### Каталог і розклад (Даша)

| Метод | Шлях | Що робить |
|---|---|---|
| `GET` | `/movies?search=&genre=&limit=&offset=` | пошук фільмів у прокаті |
| `GET` | `/movies/:id` | фільм з жанрами і сеансами |
| `POST` | `/movies` | **створення** фільму з жанрами і сеансами (транзакція) |
| `DELETE` | `/movies/:id` | **м'яке видалення**: зняття фільму з прокату |
| `GET` | `/screenings?date=&hallType=&limit=&offset=` | розклад на дату |
| `PATCH` | `/screenings/:id` | **оновлення**: перенесення сеансу (оптимістичне блокування) |
| `GET` | `/analytics/hall-occupancy?from=&to=` | заповнюваність залів |
| `GET` | `/analytics/top-movies-by-genre?limit=` | топ фільмів у кожному жанрі |

### Клієнти і продажі (Ліза)

| Метод | Шлях | Що робить |
|---|---|---|
| `POST` | `/bookings` | **створення** бронювання кількох місць (транзакція) |
| `POST` | `/bookings/:id/pay` | **оновлення**: оплата бронювання (песимістичне блокування) |
| `DELETE` | `/bookings/expired` | **видалення** прострочених неоплачених бронювань |
| `GET` | `/customers/:id/bookings?status=&limit=&offset=` | бронювання клієнта |
| `GET` | `/screenings/:id/free-seats` | вільні місця сеансу з цінами |
| `GET` | `/analytics/revenue-by-month` | виторг за місяцями з динамікою |
| `GET` | `/analytics/top-customers?limit=` | найкращі клієнти |

### Приклади

Створити фільм з двома сеансами:
```bash
curl -X POST http://localhost:3000/movies -H "Content-Type: application/json" -d '{
  "title": "Дюна: Частина друга",
  "durationMin": 166,
  "ageRating": "12+",
  "releaseDate": "2024-02-29",
  "genres": ["Фантастика", "Пригоди"],
  "screenings": [
    { "hallId": 2, "startTime": "2030-01-11 18:00", "basePrice": 220 },
    { "hallId": 3, "startTime": "2030-01-11 20:00", "basePrice": 300 }
  ]
}'
```
Відповідь `201`: фільм з `genres` і `screenings` (у кожного сеансу `version: 1`).

Перенести сеанс (передаємо версію, яку бачили):
```bash
curl -X PATCH http://localhost:3000/screenings/11 -H "Content-Type: application/json" \
  -d '{"startTime": "2030-01-11 21:00", "version": 1}'
```
Повторний запит з `"version": 1` поверне `409`: сеанс уже змінено, поточна версія 2.

Розклад і пошук:
```bash
curl "http://localhost:3000/screenings?date=2030-01-11&limit=10"
curl -G http://localhost:3000/movies --data-urlencode "search=інтер"
```

Зняти фільм з прокату:
```bash
curl -X DELETE http://localhost:3000/movies/6
```

### Помилки

Усі помилки повертаються як JSON `{ "error": "...", "details": ... }`:

| Статус | Коли |
|---|---|
| `400` | неправильні вхідні дані, порушення CHECK, посилання на неіснуючий запис |
| `404` | фільм, сеанс або зал не знайдено |
| `409` | конфлікт: зал зайнятий, застаріла версія, дублікат, фільм уже знято з прокату |
| `500` | непередбачена помилка сервера |

## Документація

- [docs/schema.md](docs/schema.md) - таблиці, обмеження, індекси, ER-діаграма, рішення щодо дизайну
- [docs/queries.md](docs/queries.md) - сценарії і запити Даші з SQL, поясненнями і прикладами виводу
- [docs/queries_liza.md](docs/queries_liza.md) - сценарії і запити Лізи
