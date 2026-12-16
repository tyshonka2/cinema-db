// Налаштування Knex для різних середовищ.
// Рядок підключення береться зі змінних середовища (файл .env або docker-compose).
require('dotenv').config();

const common = {
  client: 'pg',
  migrations: {
    directory: './migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './seeds',
  },
  pool: { min: 0, max: 10 },
};

module.exports = {
  development: {
    ...common,
    connection: process.env.DATABASE_URL,
  },
  test: {
    ...common,
    connection: process.env.TEST_DATABASE_URL,
  },
  production: {
    ...common,
    connection: process.env.DATABASE_URL,
  },
};
