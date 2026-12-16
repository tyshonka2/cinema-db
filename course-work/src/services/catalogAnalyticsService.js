// Аналітика по каталогу і розкладу (частина Даші).
const db = require('../db');
const repo = require('../repositories/catalogAnalyticsRepository');
const { ValidationError } = require('../errors');
const v = require('../validation/validators');

// АНАЛІТИЧНИЙ ЗАПИТ 1: заповнюваність залів по сеансах за період
async function hallOccupancy(params = {}) {
  const from = v.parseDate(params.from, 'from');
  const to = v.parseDate(params.to, 'to');
  if (from > to) throw new ValidationError('Дата "from" має бути не пізніше за "to"');
  return repo.hallOccupancy(db, { from, to });
}

// АНАЛІТИЧНИЙ ЗАПИТ 2: топ-N фільмів у кожному жанрі за виторгом
async function topMoviesByGenre(params = {}) {
  const limit = params.limit === undefined ? 3 : v.parsePositiveInt(params.limit, 'limit');
  if (limit > 20) throw new ValidationError('limit має бути не більше 20');
  return repo.topMoviesByGenre(db, { limit });
}

module.exports = { hallOccupancy, topMoviesByGenre };
