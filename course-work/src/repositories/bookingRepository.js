// Доступ до даних: клієнти, бронювання, квитки, оплати (частина Лізи).
// Кожна функція приймає db: звичайне підключення або транзакцію (trx).

const BOOKING_TTL_MINUTES = 15;

function findCustomer(db, customerId) {
  return db('customers').where({ customer_id: customerId }).first();
}

// Сеанс для бронювання: зал, ціна, чи не знято фільм з прокату, чи сеанс у майбутньому.
// forShare = true ставить на рядок сеансу спільне блокування (FOR SHARE): поки бронювання
// не завершилось, ніхто не перенесе сеанс в інший зал, але інші бронювання не чекають.
function findScreeningForBooking(db, screeningId, { forShare = false } = {}) {
  const q = db('screenings as s')
    .join('movies as m', 'm.movie_id', 's.movie_id')
    .where('s.screening_id', screeningId)
    .first(
      's.screening_id',
      's.hall_id',
      's.start_time',
      's.base_price',
      'm.title',
      'm.deleted_at as movie_deleted_at',
      db.raw('s.start_time > LOCALTIMESTAMP AS is_future'),
    );
  return forShare ? q.forShare('s') : q;
}

function findSeats(db, seatIds) {
  return db('seats').whereIn('seat_id', seatIds).orderBy('seat_id');
}

// Місця зі списку, які вже зайняті на цей сеанс
function findTakenSeatIds(db, screeningId, seatIds) {
  return db('tickets')
    .where('screening_id', screeningId)
    .whereIn('seat_id', seatIds)
    .orderBy('seat_id')
    .pluck('seat_id');
}

// Нове бронювання: статус pending, оплатити треба протягом 15 хвилин
async function insertBooking(db, customerId) {
  const [row] = await db('bookings')
    .insert({
      customer_id: customerId,
      status: 'pending',
      created_at: db.raw('LOCALTIMESTAMP(0)'),
      expires_at: db.raw(`LOCALTIMESTAMP(0) + INTERVAL '${BOOKING_TTL_MINUTES} minutes'`),
    })
    .returning('*');
  return row;
}

function insertTickets(db, tickets) {
  return db('tickets').insert(tickets).returning('*');
}

// Бронювання з квитками (ряд, місце, ціна) і загальною сумою
async function findBookingWithTickets(db, bookingId) {
  const booking = await db('bookings').where({ booking_id: bookingId }).first();
  if (!booking) return null;
  const tickets = await db('tickets as t')
    .join('seats as se', 'se.seat_id', 't.seat_id')
    .join('screenings as s', 's.screening_id', 't.screening_id')
    .join('movies as m', 'm.movie_id', 's.movie_id')
    .where('t.booking_id', bookingId)
    .orderBy(['t.screening_id', 'se.row_number', 'se.seat_number'])
    .select(
      't.ticket_id',
      't.screening_id',
      'm.title',
      's.start_time',
      't.seat_id',
      'se.row_number',
      'se.seat_number',
      'se.seat_type',
      't.price',
    );
  const payment = await db('payments').where({ booking_id: bookingId }).first();
  const total = Math.round(tickets.reduce((sum, t) => sum + t.price, 0) * 100) / 100;
  return { ...booking, total, tickets, payment: payment || null };
}

// Песимістичне блокування: SELECT ... FOR UPDATE.
// Друга транзакція, що хоче заблокувати той самий рядок, чекатиме, поки перша завершиться.
function findBookingForUpdate(db, bookingId) {
  return db('bookings')
    .where({ booking_id: bookingId })
    .first('*', db.raw('expires_at > LOCALTIMESTAMP AS is_active'))
    .forUpdate();
}

async function ticketsSummary(db, bookingId) {
  const [row] = await db('tickets')
    .where({ booking_id: bookingId })
    .select(db.raw('COUNT(*) AS tickets_count'), db.raw('COALESCE(SUM(price), 0) AS amount'));
  return row;
}

async function insertPayment(db, { bookingId, amount, method }) {
  const [row] = await db('payments')
    .insert({ booking_id: bookingId, amount, method, paid_at: db.raw('LOCALTIMESTAMP(0)') })
    .returning('*');
  return row;
}

function markPaid(db, bookingId) {
  return db('bookings')
    .where({ booking_id: bookingId, status: 'pending' })
    .update({ status: 'paid', updated_at: db.fn.now() });
}

// Фізичне видалення прострочених неоплачених бронювань.
// Квитки видаляються автоматично: tickets.booking_id ... ON DELETE CASCADE.
async function deleteExpired(db) {
  const expired = db('bookings').where('status', 'pending').whereRaw('expires_at < LOCALTIMESTAMP');
  const [{ tickets }] = await db('tickets')
    .whereIn('booking_id', expired.clone().select('booking_id'))
    .count({ tickets: '*' });
  const deleted = await expired.clone().del().returning('booking_id');
  return { deletedBookings: deleted.map((r) => r.booking_id), deletedTickets: tickets };
}

// Бронювання клієнта від нових до старих: кількість квитків і сума в кожному
async function customerBookings(db, { customerId, status, limit, offset }) {
  const base = db('bookings as b').where('b.customer_id', customerId);
  if (status) base.where('b.status', status);

  const [{ total }] = await base.clone().count({ total: '*' });
  const items = await base
    .clone()
    .leftJoin('tickets as t', 't.booking_id', 'b.booking_id')
    .groupBy('b.booking_id')
    .select(
      'b.booking_id',
      'b.status',
      'b.created_at',
      'b.expires_at',
      db.raw('COUNT(t.ticket_id) AS tickets_count'),
      db.raw('COALESCE(SUM(t.price), 0) AS total'),
    )
    .orderBy([{ column: 'b.created_at', order: 'desc' }, { column: 'b.booking_id', order: 'desc' }])
    .limit(limit)
    .offset(offset);
  return { total, items };
}

// Вільні місця сеансу: місця залу, на які немає квитка (LEFT JOIN ... IS NULL)
function freeSeats(db, screening) {
  return db('seats as se')
    .leftJoin('tickets as t', function joinTickets() {
      this.on('t.seat_id', '=', 'se.seat_id').andOn('t.screening_id', '=', db.raw('?', [screening.screening_id]));
    })
    .where('se.hall_id', screening.hall_id)
    .whereNull('t.ticket_id')
    .orderBy(['se.row_number', 'se.seat_number'])
    .select('se.seat_id', 'se.row_number', 'se.seat_number', 'se.seat_type');
}

module.exports = {
  BOOKING_TTL_MINUTES,
  findCustomer,
  findScreeningForBooking,
  findSeats,
  findTakenSeatIds,
  insertBooking,
  insertTickets,
  findBookingWithTickets,
  findBookingForUpdate,
  ticketsSummary,
  insertPayment,
  markPaid,
  deleteExpired,
  customerBookings,
  freeSeats,
};
