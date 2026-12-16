// Виконується один раз перед усіма тестами: доводить тестову базу до останньої міграції.
require('dotenv').config();
const knexLib = require('knex');
const config = require('../../knexfile');

module.exports = async () => {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error('Не задано TEST_DATABASE_URL (див. .env.example)');
  }
  const knex = knexLib(config.test);
  try {
    await knex.migrate.latest();
  } finally {
    await knex.destroy();
  }
};
