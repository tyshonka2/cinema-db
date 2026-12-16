// Модульні тести валідації: без бази даних
const v = require('../../src/validation/validators');
const { ValidationError } = require('../../src/errors');

describe('parsePositiveInt', () => {
  test.each([[1, 1], ['42', 42]])('%p -> %p', (input, expected) => {
    expect(v.parsePositiveInt(input, 'id')).toBe(expected);
  });
  test.each([0, -1, 1.5, 'abc', '', null, undefined])('відхиляє %p', (input) => {
    expect(() => v.parsePositiveInt(input, 'id')).toThrow(ValidationError);
  });
});

describe('parsePagination', () => {
  test('значення за замовчуванням', () => {
    expect(v.parsePagination({})).toEqual({ limit: 20, offset: 0 });
  });
  test('рядки з query string', () => {
    expect(v.parsePagination({ limit: '5', offset: '10' })).toEqual({ limit: 5, offset: 10 });
  });
  test.each([{ limit: 0 }, { limit: 101 }, { offset: -1 }, { limit: 'x' }])('відхиляє %p', (q) => {
    expect(() => v.parsePagination(q)).toThrow(ValidationError);
  });
});

describe('parseDateTime', () => {
  test.each([
    ['2030-01-10 18:00', '2030-01-10 18:00:00'],
    ['2030-01-10T18:00', '2030-01-10 18:00:00'],
    ['2030-01-10 18:00:30', '2030-01-10 18:00:30'],
  ])('%p -> %p', (input, expected) => {
    expect(v.parseDateTime(input, 't')).toBe(expected);
  });
  test.each(['2030-01-10', '18:00', '2030-01-10 25:00', '2030-13-01 10:00', 'завтра', 123])('відхиляє %p', (input) => {
    expect(() => v.parseDateTime(input, 't')).toThrow(ValidationError);
  });
});

describe('parsePrice', () => {
  test.each([[150, 150], [170.5, 170.5], ['99.99', 99.99]])('%p -> %p', (input, expected) => {
    expect(v.parsePrice(input, 'p')).toBe(expected);
  });
  test.each([0, -10, 10.555, 'abc', null])('відхиляє %p', (input) => {
    expect(() => v.parsePrice(input, 'p')).toThrow(ValidationError);
  });
});

describe('validateMovieInput', () => {
  const ok = { title: '  Дюна ', durationMin: 155, ageRating: '12+', genres: ['Фантастика', 'Фантастика', 'Пригоди'] };

  test('нормалізує назву і прибирає дублікати жанрів', () => {
    expect(v.validateMovieInput(ok)).toMatchObject({ title: 'Дюна', genres: ['Фантастика', 'Пригоди'], releaseDate: null });
  });

  test('збирає всі помилки разом', () => {
    try {
      v.validateMovieInput({ title: '', durationMin: 500, ageRating: 'PG', genres: 'драма', releaseDate: 'вчора' });
      throw new Error('мала бути помилка');
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect(e.details).toHaveLength(5);
    }
  });

  test('відсутні дані', () => {
    expect(() => v.validateMovieInput(null)).toThrow(ValidationError);
  });
});

describe('intervalsOverlap і findOverlapsWithinRequest', () => {
  test('інтервали, що лише торкаються, не перетинаються', () => {
    expect(v.intervalsOverlap(0, 10, 10, 20)).toBe(false);
    expect(v.intervalsOverlap(0, 10, 9, 20)).toBe(true);
  });

  test('знаходить сеанси одного запиту, що перетинаються в одному залі', () => {
    const s = [
      { hallId: 1, startTime: '2030-01-01 10:00:00' },
      { hallId: 1, startTime: '2030-01-01 11:00:00' }, // перетинається з першим (тривалість 90 хв)
      { hallId: 2, startTime: '2030-01-01 10:30:00' }, // інший зал
      { hallId: 1, startTime: '2030-01-01 12:30:00' }, // після другого
    ];
    expect(v.findOverlapsWithinRequest(s, 90)).toEqual([[0, 1]]);
  });
});
