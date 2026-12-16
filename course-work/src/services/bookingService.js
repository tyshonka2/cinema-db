// Бізнес-логіка: бронювання, оплати, вільні місця (частина Лізи).
const db = require('../db');
const repo = require('../repositories/bookingRepository');
const { ValidationError, NotFoundError, ConflictError, mapDbError } = require('../errors');
const v = require('../validation/validators');
const sv = require('../validation/salesValidators');

/**
 * СЦЕНАРІЙ СТВОРЕННЯ.
 * Бронює кілька місць на сеанс в одній транзакції:
 *   1) INSERT у bookings (статус pending, оплатити протягом 15 хвилин),
 *   2) INSERT квитків у tickets (по одному на кожне місце).
 * Якщо будь-яка перевірка або вставка не вдалася, транзакція відкочується,
 * і в базі не залишається ні бронювання, ні квитків.
 *
 * Гонка двох клієнтів за одне місце: обидва можуть пройти перевірку "місце вільне",
 * але база не дасть вставити другий квиток через UNIQUE (screening_id, seat_id).
 * mapDbError перетворює цю помилку на 409, а транзакція відкочується.
 */
async function createBooking(input = {}) {
  const customerId = v.parsePositiveInt(input.customerId, 'customerId');
  const screeningId = v.parsePositiveInt(input.screeningId, 'screeningId');
  const seatIds = sv.parseSeatIds(input.seatIds);

  try {
    return await db.transaction(async (trx) => {
      const customer = await repo.findCustomer(trx, customerId);
      if (!customer) throw new NotFoundError(`Клієнта ${customerId} не знайдено`);

      const screening = await repo.findScreeningForBooking(trx, screeningId, { forShare: true });
      if (!screening) throw new NotFoundError(`Сеанс ${screeningId} не знайдено`);
      if (!screening.is_future) throw new ConflictError('Сеанс уже почався або минув: бронювання неможливе');
      if (screening.movie_deleted_at) throw new ConflictError(`Фільм "${screening.title}" знято з прокату`);

      // Усі місця мають існувати і належати залу цього сеансу
      const seats = await repo.findSeats(trx, seatIds);
      const wrongSeats = seatIds.filter(
        (id) => !seats.some((s) => s.seat_id === id && s.hall_id === screening.hall_id),
      );
      if (wrongSeats.length) {
        throw new ValidationError(`Місця не належать залу цього сеансу: ${wrongSeats.join(', ')}`, wrongSeats);
      }

      const taken = await repo.findTakenSeatIds(trx, screeningId, seatIds);
      if (taken.length) {
        throw new ConflictError(`Місця вже зайняті: ${taken.join(', ')}`, { takenSeatIds: taken });
      }

      const booking = await repo.insertBooking(trx, customerId);
      await repo.insertTickets(trx, seats.map((seat) => ({
        booking_id: booking.booking_id,
        screening_id: screeningId,
        seat_id: seat.seat_id,
        price: sv.ticketPrice(screening.base_price, seat.seat_type),
      })));

      return repo.findBookingWithTickets(trx, booking.booking_id);
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * СЦЕНАРІЙ ОНОВЛЕННЯ (песимістичне блокування).
 * Оплачує бронювання: створює запис у payments і змінює статус на paid.
 *
 * SELECT ... FOR UPDATE блокує рядок бронювання до кінця транзакції.
 * Якщо два запити одночасно оплачують те саме бронювання, другий чекає,
 * а після завершення першого бачить статус paid і отримує 409.
 * Так бронювання не можна оплатити двічі.
 */
async function payBooking(bookingIdRaw, input = {}) {
  const bookingId = v.parsePositiveInt(bookingIdRaw, 'bookingId');
  const method = sv.parsePaymentMethod(input.method);

  try {
    return await db.transaction(async (trx) => {
      const booking = await repo.findBookingForUpdate(trx, bookingId);
      if (!booking) throw new NotFoundError(`Бронювання ${bookingId} не знайдено`);
      if (booking.status === 'paid') throw new ConflictError(`Бронювання ${bookingId} вже оплачено`);
      if (booking.status !== 'pending') throw new ConflictError(`Бронювання ${bookingId} скасовано`);
      if (!booking.is_active) {
        throw new ConflictError(`Час на оплату бронювання ${bookingId} минув (${booking.expires_at})`);
      }

      const { tickets_count: ticketsCount, amount } = await repo.ticketsSummary(trx, bookingId);
      if (ticketsCount === 0) throw new ConflictError(`У бронюванні ${bookingId} немає квитків`);

      await repo.insertPayment(trx, { bookingId, amount, method });
      await repo.markPaid(trx, bookingId);
      return repo.findBookingWithTickets(trx, bookingId);
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * СЦЕНАРІЙ ВИДАЛЕННЯ (фізичне видалення).
 * Видаляє неоплачені бронювання, час оплати яких минув. Їхні квитки видаляються
 * каскадно (ON DELETE CASCADE), тому місця знову стають вільними.
 * Оплачені бронювання не зачіпаються незалежно від expires_at.
 */
async function deleteExpiredBookings() {
  try {
    return await db.transaction(async (trx) => {
      const result = await repo.deleteExpired(trx);
      return { deleted_bookings: result.deletedBookings.length, deleted_tickets: result.deletedTickets,
        booking_ids: result.deletedBookings };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * ПРОСТИЙ SELECT 1: бронювання клієнта від нових до старих,
 * з фільтром за статусом і пагінацією.
 */
async function getCustomerBookings(customerIdRaw, params = {}) {
  const customerId = v.parsePositiveInt(customerIdRaw, 'customerId');
  const status = sv.parseBookingStatus(params.status);
  const { limit, offset } = v.parsePagination(params);
  const customer = await repo.findCustomer(db, customerId);
  if (!customer) throw new NotFoundError(`Клієнта ${customerId} не знайдено`);
  const result = await repo.customerBookings(db, { customerId, status, limit, offset });
  return { customer_id: customerId, ...result, limit, offset };
}

/**
 * ПРОСТИЙ SELECT 2: вільні місця сеансу з ціною кожного місця.
 */
async function getFreeSeats(screeningIdRaw) {
  const screeningId = v.parsePositiveInt(screeningIdRaw, 'screeningId');
  const screening = await repo.findScreeningForBooking(db, screeningId);
  if (!screening) throw new NotFoundError(`Сеанс ${screeningId} не знайдено`);
  const seats = await repo.freeSeats(db, screening);
  return {
    screening_id: screeningId,
    start_time: screening.start_time,
    free_count: seats.length,
    seats: seats.map((s) => ({ ...s, price: sv.ticketPrice(screening.base_price, s.seat_type) })),
  };
}

module.exports = { createBooking, payBooking, deleteExpiredBookings, getCustomerBookings, getFreeSeats };
