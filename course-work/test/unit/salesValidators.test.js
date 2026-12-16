// Модульні тести валідації продажів (Ліза): без бази даних
const sv = require('../../src/validation/salesValidators');
const { ValidationError } = require('../../src/errors');

describe('parseSeatIds', () => {
  test('правильний список', () => {
    expect(sv.parseSeatIds([3, 1, 2])).toEqual([3, 1, 2]);
  });
  test.each([[[]], [[1, 1]], [[0]], [[1.5]], [['1']], [null], [Array.from({ length: 11 }, (_, i) => i + 1)]])(
    'відхиляє %p', (input) => {
      expect(() => sv.parseSeatIds(input)).toThrow(ValidationError);
    },
  );
});

describe('parsePaymentMethod і parseBookingStatus', () => {
  test.each(sv.PAYMENT_METHODS)('приймає метод %s', (m) => expect(sv.parsePaymentMethod(m)).toBe(m));
  test('відхиляє невідомий метод', () => expect(() => sv.parsePaymentMethod('crypto')).toThrow(ValidationError));
  test('статус: порожній = без фільтра', () => {
    expect(sv.parseBookingStatus(undefined)).toBeNull();
    expect(sv.parseBookingStatus('')).toBeNull();
    expect(sv.parseBookingStatus('paid')).toBe('paid');
    expect(() => sv.parseBookingStatus('lost')).toThrow(ValidationError);
  });
});

describe('ticketPrice', () => {
  test.each([
    [150, 'standard', 150],
    [150, 'vip', 225],
    [170.5, 'vip', 255.75],
    [99.99, 'vip', 149.99], // 149.985 округлюється до копійок
  ])('%p грн, місце %s -> %p', (base, type, expected) => {
    expect(sv.ticketPrice(base, type)).toBe(expected);
  });
});
