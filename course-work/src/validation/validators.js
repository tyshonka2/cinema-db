// Функції валідації вхідних даних. Не звертаються до бази, тому покриті модульними тестами.
const { ValidationError } = require('../errors');

const AGE_RATINGS = ['0+', '6+', '12+', '16+', '18+'];

// Ціле число > 0 (id, кількість)
function parsePositiveInt(value, field) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(n) || n <= 0) {
    throw new ValidationError(`Поле "${field}" має бути цілим додатним числом`);
  }
  return n;
}

// Пагінація: limit 1..100 (за замовчуванням 20), offset >= 0 (за замовчуванням 0)
function parsePagination(query = {}) {
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ValidationError('limit має бути цілим числом від 1 до 100');
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ValidationError('offset має бути цілим числом >= 0');
  }
  return { limit, offset };
}

// Дата "YYYY-MM-DD"
function parseDate(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || isNaN(Date.parse(value))) {
    throw new ValidationError(`Поле "${field}" має бути датою у форматі YYYY-MM-DD`);
  }
  return value;
}

// Дата і час "YYYY-MM-DD HH:MM" або "YYYY-MM-DDTHH:MM" (секунди необов'язкові).
// Повертаємо у вигляді "YYYY-MM-DD HH:MM:SS" для PostgreSQL.
function parseDateTime(value, field) {
  const m = typeof value === 'string'
    && value.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    throw new ValidationError(`Поле "${field}" має бути датою і часом у форматі YYYY-MM-DD HH:MM`);
  }
  const [, date, hh, mm, ss = '00'] = m;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss) > 59 || isNaN(Date.parse(date))) {
    throw new ValidationError(`Поле "${field}" містить неіснуючу дату або час`);
  }
  return `${date} ${hh}:${mm}:${ss}`;
}

// Ціна: число > 0, не більше двох знаків після коми
function parsePrice(value, field) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || Math.round(n * 100) !== n * 100) {
    throw new ValidationError(`Поле "${field}" має бути додатною ціною з не більше ніж двома знаками після коми`);
  }
  return n;
}

// Дані нового фільму
function validateMovieInput(input) {
  if (!input || typeof input !== 'object') throw new ValidationError('Не передано дані фільму');
  const errors = [];
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length === 0 || title.length > 200) errors.push('title: від 1 до 200 символів');
  if (!Number.isInteger(input.durationMin) || input.durationMin < 30 || input.durationMin > 300) {
    errors.push('durationMin: ціле число від 30 до 300');
  }
  if (!AGE_RATINGS.includes(input.ageRating)) {
    errors.push(`ageRating: одне з ${AGE_RATINGS.join(', ')}`);
  }
  if (input.releaseDate !== undefined && input.releaseDate !== null) {
    try { parseDate(input.releaseDate, 'releaseDate'); } catch (e) { errors.push('releaseDate: формат YYYY-MM-DD'); }
  }
  if (!Array.isArray(input.genres) || input.genres.length === 0) {
    errors.push('genres: непорожній список назв жанрів');
  } else if (input.genres.some((g) => typeof g !== 'string' || g.trim() === '')) {
    errors.push('genres: кожен жанр має бути непорожнім рядком');
  }
  if (errors.length) throw new ValidationError('Неправильні дані фільму', errors);

  return {
    title,
    description: input.description ?? null,
    durationMin: input.durationMin,
    ageRating: input.ageRating,
    releaseDate: input.releaseDate ?? null,
    // прибираємо дублікати жанрів
    genres: [...new Set(input.genres.map((g) => g.trim()))],
  };
}

// Список сеансів, що створюються разом з фільмом
function validateScreeningsInput(screenings) {
  if (screenings === undefined) return [];
  if (!Array.isArray(screenings)) throw new ValidationError('screenings має бути списком');
  return screenings.map((s, i) => ({
    hallId: parsePositiveInt(s && s.hallId, `screenings[${i}].hallId`),
    startTime: parseDateTime(s && s.startTime, `screenings[${i}].startTime`),
    basePrice: parsePrice(s && s.basePrice, `screenings[${i}].basePrice`),
  }));
}

// Чи перетинаються два інтервали [aStart, aEnd) і [bStart, bEnd)
function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

// Перевірка, що сеанси з одного запиту не перетинаються між собою в одному залі.
// Час передається рядками "YYYY-MM-DD HH:MM:SS", тривалість фільму в хвилинах.
function findOverlapsWithinRequest(screenings, durationMin) {
  const toMs = (t) => Date.parse(t.replace(' ', 'T') + 'Z');
  const conflicts = [];
  for (let i = 0; i < screenings.length; i += 1) {
    for (let j = i + 1; j < screenings.length; j += 1) {
      const a = screenings[i];
      const b = screenings[j];
      if (a.hallId !== b.hallId) continue;
      const aStart = toMs(a.startTime);
      const bStart = toMs(b.startTime);
      const dur = durationMin * 60 * 1000;
      if (intervalsOverlap(aStart, aStart + dur, bStart, bStart + dur)) conflicts.push([i, j]);
    }
  }
  return conflicts;
}

module.exports = {
  AGE_RATINGS,
  parsePositiveInt,
  parsePagination,
  parseDate,
  parseDateTime,
  parsePrice,
  validateMovieInput,
  validateScreeningsInput,
  intervalsOverlap,
  findOverlapsWithinRequest,
};
