# Лаба 6: Міграції з Prisma ORM

Умова: [lab_6.md](https://github.com/ZheniaTrochun/db-intro-course/blob/master/labs/6%20-%20Migrations/lab_6.md)

**Суть:** підключити Prisma до існуючої бази (`prisma db pull`), зробити кілька окремих міграцій (нова таблиця, зміна таблиці, видалення колонки) і показати, що вставка й читання через Prisma Client працюють. Здаються: папка `prisma/` (з `schema.prisma` і `migrations/`), `migration-notes.md`, скрипт або скріншот Prisma Studio.

## Крок 0 - Даша (спільна інфраструктура, робиться першим)
```bash
cd lab-6
npm init -y
npm install prisma@6 @prisma/client@6   # саме 6: у 7+ інший формат конфігу
npx prisma init                      # DATABASE_URL у .env:
# postgresql://postgres:password123@localhost:5432/cinema
npx prisma db pull                   # моделі з нашої бази
mkdir -p prisma/migrations/0_init
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0_init/migration.sql
npx prisma migrate resolve --applied 0_init   # позначити базову міграцію як застосовану
```
Закомітити в `main` (крім `.env`, замість нього `.env.example`). Після цього обидві працюють паралельно.

## Даша -> міграція `add-reviews` + `test.js`
- Нова модель `Review` (review_id, movie_id -> movies, customer_id -> customers, rating 1-5, comment, created_at).
- `npx prisma migrate dev --name add-reviews`
- `test.js`: через Prisma Client створити відгук і прочитати фільм разом з відгуками. Скріншот виводу.

## Ліза -> міграції `add-birth-date-to-customers` і `drop-phone-from-customers`
- Додати поле `birth_date DateTime?` у `customers` -> `npx prisma migrate dev --name add-birth-date-to-customers`
- Видалити поле `phone` з `customers` -> `npx prisma migrate dev --name drop-phone-from-customers`
- Відкрити `npx prisma studio`, додати клієнта з датою народження - скріншот.

Ви міняєте **різні моделі**, тому міграції з двох гілок не конфліктують. Після злиття кожна робить `npx prisma migrate dev`, щоб застосувати чужі.

## `migration-notes.md` (кожна пише про свої міграції, збирає Даша)
Для кожної міграції: що змінилося, фрагмент `schema.prisma` до і після, згенерований SQL з `migration.sql`.
