# Кінотеатр: система бронювання квитків

Проєкт з курсу "Вступ до баз даних" (КПІ ім. Ігоря Сікорського).
Виконавці: **Даша**, **Ліза**.

## Структура репозиторію

| Папка / файл | Що там |
|---|---|
| [CONTRACT.md](CONTRACT.md) | Схема БД: усі таблиці, колонки, зв'язки, бізнес-правила |
| [PLAN.md](PLAN.md) | Хто що робить, графік, як працювати з git |
| [lab-1](lab-1) | ER-діаграма і вимоги |
| [lab-2](lab-2) | DDL (CREATE TABLE) і тестові дані |
| [lab-3](lab-3) | OLTP-запити |
| [lab-4](lab-4) | OLAP-запити |
| [lab-5](lab-5) | Нормалізація |
| [lab-6](lab-6) | Міграції з Prisma |
| [course-work](course-work) | Курсова робота: backend на TypeScript + Prisma |

## Запуск бази даних

Потрібен [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up -d
```

- PostgreSQL: `localhost:5432`, база `cinema`, користувач `postgres`, пароль `password123`
- pgAdmin: http://localhost:8080, логін `root@kpi.edu`, пароль `password123`
  - у pgAdmin: Register -> Server, Host = `postgres`, Port = `5432`, user `postgres`, пароль `password123`

При **першому** запуску автоматично виконуються `lab-2/01_schema.sql` і `lab-2/02_seed.sql`.
Щоб перестворити базу з нуля (наприклад, після зміни схеми або даних):

```bash
docker compose down -v
docker compose up -d
```
