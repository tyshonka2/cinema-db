// Доступ до даних: фільми та жанри.
// Кожна функція приймає db: це або звичайне підключення, або транзакція (trx).
// Усі значення передаються через параметри Knex, тому SQL-ін'єкції неможливі.

// Фільм за id; forUpdate = true блокує рядок до кінця транзакції (песимістичне блокування)
function findById(db, movieId, { forUpdate = false } = {}) {
  const q = db('movies').where({ movie_id: movieId }).first();
  return forUpdate ? q.forUpdate() : q;
}

// Чи є вже у прокаті фільм з такою назвою і датою виходу (захист від дублікатів)
function findActiveDuplicate(db, title, releaseDate) {
  return db('movies')
    .whereRaw('lower(title) = lower(?)', [title])
    .andWhere((qb) => {
      if (releaseDate) qb.where('release_date', releaseDate);
      else qb.whereNull('release_date');
    })
    .whereNull('deleted_at')
    .first('movie_id');
}

async function insertMovie(db, movie) {
  const [row] = await db('movies')
    .insert({
      title: movie.title,
      description: movie.description,
      duration_min: movie.durationMin,
      age_rating: movie.ageRating,
      release_date: movie.releaseDate,
    })
    .returning('*');
  return row;
}

// Повертає id переданих жанрів, створюючи відсутні.
// Порівняння без урахування регістру: "драма" і "Драма" вважаються одним жанром.
// ON CONFLICT DO NOTHING захищає від дубліката, якщо паралельний запит щойно створив той самий жанр.
async function ensureGenres(db, names) {
  const lower = names.map((n) => n.toLowerCase());
  const existing = await db('genres').whereIn(db.raw('lower(name)'), lower).select('genre_id', 'name');
  const existingLower = new Set(existing.map((g) => g.name.toLowerCase()));
  const missing = names.filter((n) => !existingLower.has(n.toLowerCase()));
  if (missing.length) {
    await db('genres').insert(missing.map((name) => ({ name }))).onConflict('name').ignore();
  }
  return db('genres').whereIn(db.raw('lower(name)'), lower).select('genre_id', 'name');
}

function linkGenres(db, movieId, genreIds) {
  return db('movie_genres').insert(genreIds.map((genreId) => ({ movie_id: movieId, genre_id: genreId })));
}

function findGenreNames(db, movieId) {
  return db('movie_genres as mg')
    .join('genres as g', 'g.genre_id', 'mg.genre_id')
    .where('mg.movie_id', movieId)
    .orderBy('g.name')
    .pluck('g.name');
}

// М'яке видалення: фільм залишається в базі (для історії продажів), але позначається датою
async function softDelete(db, movieId) {
  const [row] = await db('movies')
    .where({ movie_id: movieId })
    .whereNull('deleted_at')
    .update({ deleted_at: db.fn.now(), updated_at: db.fn.now() })
    .returning(['movie_id', 'title', 'deleted_at']);
  return row;
}

// Екранування символів % і _ для пошуку через ILIKE
function escapeLike(text) {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// Пошук фільмів у прокаті: за частиною назви і/або жанром, з пагінацією
async function search(db, { query, genre, limit, offset }) {
  const base = db('movies as m').whereNull('m.deleted_at');
  if (query) base.where('m.title', 'ilike', `%${escapeLike(query)}%`);
  if (genre) {
    base.whereExists(function genreFilter() {
      this.select(db.raw('1'))
        .from('movie_genres as mg')
        .join('genres as g', 'g.genre_id', 'mg.genre_id')
        .whereRaw('mg.movie_id = m.movie_id')
        .whereRaw('lower(g.name) = lower(?)', [genre]);
    });
  }

  const [{ total }] = await base.clone().count({ total: '*' });
  const items = await base
    .clone()
    .select(
      'm.movie_id',
      'm.title',
      'm.duration_min',
      'm.age_rating',
      'm.release_date',
      db.raw(`COALESCE((
        SELECT array_agg(g.name ORDER BY g.name)
        FROM movie_genres mg JOIN genres g ON g.genre_id = mg.genre_id
        WHERE mg.movie_id = m.movie_id
      ), '{}') AS genres`),
    )
    .orderBy([{ column: 'm.title' }, { column: 'm.movie_id' }])
    .limit(limit)
    .offset(offset);

  return { total, items };
}

module.exports = {
  findById,
  findActiveDuplicate,
  insertMovie,
  ensureGenres,
  linkGenres,
  findGenreNames,
  softDelete,
  search,
};
