# Лаба 6: Міграції з Prisma ORM

Умова: [lab_6.md](https://github.com/ZheniaTrochun/db-intro-course/blob/master/labs/6%20-%20Migrations/lab_6.md)

**Суть:** підключити Prisma до існуючої бази (`prisma db pull`), зробити кілька окремих міграцій (нова таблиця, зміна таблиці, видалення стовпця) і показати, що вставка й читання через Prisma Client працюють. Здаються: папка `prisma/` (з `schema.prisma` і `migrations/`), `migration-notes.md`, скрипт або скріншот Prisma Studio.

Використовуємо **Prisma 6** (`prisma@6`, `@prisma/client@6`): у 7+ інший формат конфігурації.

## Розподіл

| | Даша | Ліза |
|---|---|---|
| Крок 0 | Ініціалізація Prisma, `db pull`, базова міграція `0_init` | - |
| Міграції | `add-trailers` (нова таблиця `trailers`, зв'язок з `movies`) | `add-birth-date-to-customers` (зміна таблиці), `drop-phone-from-customers` (видалення стовпця) |
| Перевірка | `test.js`: вставка трейлера і читання фільмів з трейлерами | Prisma Studio: додати клієнта з датою народження, скріншот |
| Опис | `migration_notes_dasha.md` | `migration_notes_liza.md` |
| Звіт | збирає `migration-notes.md` з двох частин | |

Кожна змінює **свою модель** у `schema.prisma` (Даша: `movies` і нова `trailers`, Ліза: `customers`), тому при злитті гілок конфліктів не буде.

## Крок 0 (Даша, робиться першим)

Перед початком база має бути "свіжою": лише `lab-2/01_schema.sql` і `lab-2/02_seed.sql`.

```bash
cd lab-6
npm init -y
npm install prisma@6 --save-dev
npm install @prisma/client@6
npx prisma init --datasource-provider postgresql
```

У файлі `lab-6/.env`:
```
DATABASE_URL="postgresql://postgres:password123@localhost:5432/cinema?schema=public"
```

```bash
npx prisma db pull
mkdir -p prisma/migrations/0_init
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0_init/migration.sql
npx prisma migrate resolve --applied 0_init
```

`0_init` - базова міграція: вона описує схему, яка вже є в базі, і позначається як застосована, щоб Prisma не намагалась створити таблиці вдруге.
`.env` у git не потрапляє (він у `.gitignore`), замість нього в репозиторії лежить `.env.example`.

## Як Лізі почати після кроку 0

```bash
git checkout main
git pull
git checkout -b liza/lab-6
cd lab-6
npm install
```
1. Скопіювати `.env.example` у `.env` (пароль `password123`).
2. Перестворити базу: у pgAdmin виконати `lab-2/01_schema.sql`, потім `lab-2/02_seed.sql`.
3. Позначити базову міграцію застосованою і застосувати ті, що вже є в `main`:
   ```bash
   npx prisma migrate resolve --applied 0_init
   npx prisma migrate deploy
   ```
4. У `prisma/schema.prisma` в моделі `customers` додати поле `birth_date DateTime? @db.Date`, потім:
   ```bash
   npx prisma migrate dev --name add-birth-date-to-customers
   ```
5. З моделі `customers` видалити поле `phone`, потім:
   ```bash
   npx prisma migrate dev --name drop-phone-from-customers
   ```
6. `npx prisma studio` -> таблиця `customers` -> додати клієнта з датою народження -> скріншот у `lab-6/screenshots/`.

Якщо `migrate dev` питає "We need to reset the database... Do you want to continue?", відповісти **N** (ні) і написати Даші: reset видалить усі дані.

## Як отримати чужі міграції після злиття

```bash
git checkout main
git pull
cd lab-6
npx prisma migrate deploy
```
`migrate deploy` застосовує лише ті міграції з папки `prisma/migrations/`, яких ще немає в базі.

## `migration_notes_*.md`

Для кожної своєї міграції: що змінилося, фрагмент `schema.prisma` до і після, згенерований SQL з `migration.sql`, доказ роботи (вивід скрипту або скріншот).
