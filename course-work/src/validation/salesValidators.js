// Валідація вхідних даних для бронювань і оплат (частина Лізи). Не звертається до бази.
const { ValidationError } = require('../errors');

const PAYMENT_METHODS = ['card', 'cash', 'apple_pay', 'google_pay'];
const BOOKING_STATUSES = ['pending', 'paid', 'cancelled'];
const MAX_SEATS_PER_BOOKING = 10;

// Список id місць: від 1 до 10 різних додатних цілих чисел
function parseSeatIds(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ValidationError('seatIds має бути непорожнім списком id місць');
  }
  if (value.length > MAX_SEATS_PER_BOOKING) {
    throw new ValidationError(`В одному бронюванні не більше ${MAX_SEATS_PER_BOOKING} місць`);
  }
  if (value.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new ValidationError('Кожен id місця має бути цілим додатним числом');
  }
  if (new Set(value).size !== value.length) {
    throw new ValidationError('Місця в списку не повинні повторюватися');
  }
  return value;
}

function parsePaymentMethod(value) {
  if (!PAYMENT_METHODS.includes(value)) {
    throw new ValidationError(`method має бути одним з: ${PAYMENT_METHODS.join(', ')}`);
  }
  return value;
}

// Необов'язковий фільтр статусу бронювання
function parseBookingStatus(value) {
  if (value === undefined || value === '') return null;
  if (!BOOKING_STATUSES.includes(value)) {
    throw new ValidationError(`status має бути одним з: ${BOOKING_STATUSES.join(', ')}`);
  }
  return value;
}

// Ціна квитка: VIP-місце коштує в 1.5 раза дорожче, округлення до копійок.
// Рахуємо в копійках цілими числами: інакше 99.99 * 1.5 у JavaScript дає 149.98499...
// і ціна округлилася б до 149.98 замість 149.99
function ticketPrice(basePrice, seatType) {
  const multiplier = seatType === 'vip' ? 1.5 : 1;
  const cents = Math.round(basePrice * 100);
  return Math.round(cents * multiplier) / 100;
}

module.exports = {
  PAYMENT_METHODS,
  BOOKING_STATUSES,
  MAX_SEATS_PER_BOOKING,
  parseSeatIds,
  parsePaymentMethod,
  parseBookingStatus,
  ticketPrice,
};
