// Єдине підключення до бази (Knex) для всього застосунку.
require('dotenv').config();
const { types } = require('pg');
const knexLib = require('knex');
const config = require('../knexfile');

// TIMESTAMP без часового поясу повертаємо як рядок "YYYY-MM-DD HH:MM:SS",
// щоб час не зсувався через часовий пояс комп'ютера чи контейнера
types.setTypeParser(1114, (value) => value);
// NUMERIC (ціни, суми) повертаємо як число, а не як рядок
types.setTypeParser(1700, (value) => (value === null ? null : parseFloat(value)));
// COUNT(*) повертає BIGINT; наші кількості завжди малі, тож перетворюємо на число
types.setTypeParser(20, (value) => (value === null ? null : parseInt(value, 10)));
// DATE теж повертаємо рядком "YYYY-MM-DD"
types.setTypeParser(1082, (value) => value);

const env = process.env.NODE_ENV === 'test' ? 'test' : 'development';
const db = knexLib(config[env]);

module.exports = db;
