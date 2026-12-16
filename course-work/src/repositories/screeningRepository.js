// Доступ до даних: зали і сеанси.

// Зали за списком id. forUpdate = true блокує їх до кінця транзакції:
// так два паралельні запити не зможуть одночасно поставити сеанси в один зал.
function findHallsByIds(db, hallIds, { forUpdate = false } = {}) {
  const q = db('halls').whereIn('hall_id', hallIds).orderBy('hall_id');
  return forUpdate ? q.forUpdate() : q;
}

// Поточний час сервера бази (щоб "у майбутньому" рахувалося однаково для всіх)
async function now(db) {
  const { rows } = await db.raw('SELECT LOCALTIMESTAMP(0) AS now');
  return rows[0].now;
}

// Сеанси в залі, що перетинаються з інтервалом [start, start + durationMin).
// Тривалість кожного існуючого сеансу береться з його фільму.
function findOverlapping(db, { hallId, startTime, durationMin, excludeScreeningId = null }) {
  const q = db('screenings as s')
    .join('movies as m', 'm.movie_id', 's.movie_id')
    .where('s.hall_id', hallId)
    // існуючий сеанс починається раніше, ніж закінчується новий...
    .whereRaw('s.start_time < ?::timestamp + make_interval(mins => ?)', [startTime, durationMin])
    // ...і закінчується пізніше, ніж починається новий
    .whereRaw('s.start_time + make_interval(mins => m.duration_min) > ?::timestamp', [startTime])
    .select('s.screening_id', 's.start_time', 'm.title');
  if (excludeScreeningId) q.whereNot('s.screening_id', excludeScreeningId);
  return q;
}

async function insertScreenings(db, rows) {
  if (rows.length === 0) return [];
  return db('screenings')
    .insert(rows.map((r) => ({
      movie_id: r.movieId,
      hall_id: r.hallId,
      start_time: r.startTime,
      base_price: r.basePrice,
    })))
    .returning('*');
}

// Сеанс разом з тривалістю фільму і кількістю проданих квитків
function findWithDetails(db, screeningId) {
  return db('screenings as s')
    .join('movies as m', 'm.movie_id', 's.movie_id')
    .where('s.screening_id', screeningId)
    .first(
      's.*',
      'm.title',
      'm.duration_min',
      'm.deleted_at as movie_deleted_at',
      db.raw('(SELECT COUNT(*) FROM tickets t WHERE t.screening_id = s.screening_id) AS tickets_sold'),
    );
}

// Оптимістичне блокування: оновлюємо, лише якщо версія не змінилась з моменту читання.
// Якщо хтось уже оновив сеанс, version буде іншою і UPDATE не змінить жодного рядка.
async function updateWithVersion(db, screeningId, expectedVersion, changes) {
  const [row] = await db('screenings')
    .where({ screening_id: screeningId, version: expectedVersion })
    .update({
      ...changes,
      version: db.raw('version + 1'),
      updated_at: db.fn.now(),
    })
    .returning('*');
  return row; // undefined, якщо версія не збіглася
}

function currentVersion(db, screeningId) {
  return db('screenings').where({ screening_id: screeningId }).first('version');
}

// Майбутні сеанси фільму, на які вже продано квитки
async function countFutureWithTickets(db, movieId) {
  const [{ count }] = await db('screenings as s')
    .where('s.movie_id', movieId)
    .whereRaw('s.start_time > LOCALTIMESTAMP')
    .whereExists(function sold() {
      this.select(db.raw('1')).from('tickets as t').whereRaw('t.screening_id = s.screening_id');
    })
    .count({ count: '*' });
  return count;
}

// Видаляє майбутні сеанси фільму без проданих квитків (очищення при знятті з прокату)
function deleteFutureWithoutTickets(db, movieId) {
  return db('screenings as s')
    .where('s.movie_id', movieId)
    .whereRaw('s.start_time > LOCALTIMESTAMP')
    .whereNotExists(function sold() {
      this.select(db.raw('1')).from('tickets as t').whereRaw('t.screening_id = s.screening_id');
    })
    .del();
}

// Сеанси фільму з назвою залу (для відповіді API)
function findByMovie(db, movieId) {
  return db('screenings as s')
    .join('halls as h', 'h.hall_id', 's.hall_id')
    .where('s.movie_id', movieId)
    .orderBy('s.start_time')
    .select('s.screening_id', 's.start_time', 's.base_price', 's.version', 'h.hall_id', 'h.name as hall_name', 'h.hall_type');
}

// Розклад на дату: JOIN сеансів, фільмів і залів, фільтри, сортування, пагінація
async function schedule(db, { date, hallType, limit, offset }) {
  const base = db('screenings as s')
    .join('movies as m', 'm.movie_id', 's.movie_id')
    .join('halls as h', 'h.hall_id', 's.hall_id')
    .whereNull('m.deleted_at')
    .where('s.start_time', '>=', date)
    .whereRaw("s.start_time < ?::date + INTERVAL '1 day'", [date]);
  if (hallType) base.where('h.hall_type', hallType);

  const [{ total }] = await base.clone().count({ total: '*' });
  const items = await base
    .clone()
    .select(
      's.screening_id',
      's.start_time',
      's.base_price',
      'm.movie_id',
      'm.title',
      'm.duration_min',
      'm.age_rating',
      'h.name as hall_name',
      'h.hall_type',
    )
    .orderBy([{ column: 's.start_time' }, { column: 's.screening_id' }])
    .limit(limit)
    .offset(offset);
  return { total, items };
}

module.exports = {
  findHallsByIds,
  now,
  findOverlapping,
  insertScreenings,
  findWithDetails,
  updateWithVersion,
  currentVersion,
  countFutureWithTickets,
  deleteFutureWithoutTickets,
  findByMovie,
  schedule,
};
