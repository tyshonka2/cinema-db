// Модульні тести: перетворення помилок PostgreSQL на помилки застосунку
const { mapDbError, ValidationError, ConflictError, NotFoundError } = require('../../src/errors');

test.each([
  ['23505', ConflictError, 409],   // unique_violation
  ['23503', ValidationError, 400], // foreign_key_violation
  ['23514', ValidationError, 400], // check_violation
  ['23502', ValidationError, 400], // not_null_violation
  ['22P02', ValidationError, 400], // invalid_text_representation
  ['22007', ValidationError, 400], // invalid_datetime_format
])('код %s -> %p (HTTP %i)', (code, Cls, status) => {
  const mapped = mapDbError(Object.assign(new Error('db'), { code, constraint: 'c' }));
  expect(mapped).toBeInstanceOf(Cls);
  expect(mapped.status).toBe(status);
});

test('помилки застосунку і невідомі помилки не змінюються', () => {
  const notFound = new NotFoundError('x');
  expect(mapDbError(notFound)).toBe(notFound);
  const other = new Error('boom');
  expect(mapDbError(other)).toBe(other);
});
