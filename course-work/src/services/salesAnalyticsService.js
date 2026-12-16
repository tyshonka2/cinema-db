// Аналітика продажів (частина Лізи).
const db = require('../db');
const repo = require('../repositories/salesAnalyticsRepository');
const { ValidationError } = require('../errors');
const v = require('../validation/validators');

// АНАЛІТИЧНИЙ ЗАПИТ 1: виторг за місяцями з приростом і наростаючим підсумком
function revenueByMonth() {
  return repo.revenueByMonth(db);
}

// АНАЛІТИЧНИЙ ЗАПИТ 2: найкращі клієнти
async function topCustomers(params = {}) {
  const limit = params.limit === undefined ? 10 : v.parsePositiveInt(params.limit, 'limit');
  if (limit > 100) throw new ValidationError('limit має бути не більше 100');
  return repo.topCustomers(db, { limit });
}

module.exports = { revenueByMonth, topCustomers };
