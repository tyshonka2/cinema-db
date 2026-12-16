// Бізнес-логіка: фільми (частина Даші).
const db = require('../db');
const movieRepo = require('../repositories/movieRepository');
const screeningRepo = require('../repositories/screeningRepository');
const { ValidationError, NotFoundError, ConflictError, mapDbError } = require('../errors');
const v = require('../validation/validators');

// Повний фільм з жанрами і сеансами (для відповіді API)
async function getMovieDetails(conn, movieId) {
  const movie = await movieRepo.findById(conn, movieId);
  if (!movie) throw new NotFoundError(`Фільм ${movieId} не знайдено`);
  const genres = await movieRepo.findGenreNames(conn, movieId);
  const screenings = await screeningRepo.findByMovie(conn, movieId);
  return { ...movie, genres, screenings };
}

/**
 * СЦЕНАРІЙ СТВОРЕННЯ.
 * Додає фільм разом з жанрами і розкладом сеансів в одній транзакції:
 *   1) INSERT у movies,
 *   2) INSERT нових жанрів у genres (якщо такого жанру ще немає),
 *   3) INSERT зв'язків у movie_genres,
 *   4) INSERT сеансів у screenings.
 * Якщо хоч одна перевірка або вставка не вдалася, транзакція відкочується (ROLLBACK)
 * і в базі не залишається ні фільму, ні жанрів, ні сеансів.
 */
async function createMovieWithSchedule(input) {
  // Валідація до звернення до бази
  const movie = v.validateMovieInput(input);
  const screenings = v.validateScreeningsInput(input && input.screenings);
  const selfOverlaps = v.findOverlapsWithinRequest(screenings, movie.durationMin);
  if (selfOverlaps.length) {
    throw new ValidationError('Сеанси в запиті перетинаються між собою в одному залі', selfOverlaps);
  }

  try {
    return await db.transaction(async (trx) => {
      // Блокуємо зали (SELECT ... FOR UPDATE), щоб паралельний запит не поставив
      // сеанс у той самий зал між нашою перевіркою перетинів і вставкою
      const hallIds = [...new Set(screenings.map((s) => s.hallId))];
      if (hallIds.length) {
        const halls = await screeningRepo.findHallsByIds(trx, hallIds, { forUpdate: true });
        const missing = hallIds.filter((id) => !halls.some((h) => h.hall_id === id));
        if (missing.length) throw new NotFoundError(`Зали не знайдено: ${missing.join(', ')}`);
      }

      if (await movieRepo.findActiveDuplicate(trx, movie.title, movie.releaseDate)) {
        throw new ConflictError(`Фільм "${movie.title}" вже є у прокаті`);
      }

      const now = await screeningRepo.now(trx);
      for (const s of screenings) {
        if (s.startTime <= now) {
          throw new ValidationError(`Сеанс ${s.startTime} у минулому: можна додавати лише майбутні сеанси`);
        }
        const overlaps = await screeningRepo.findOverlapping(trx, {
          hallId: s.hallId,
          startTime: s.startTime,
          durationMin: movie.durationMin,
        });
        if (overlaps.length) {
          throw new ConflictError(`Зал ${s.hallId} зайнятий у час ${s.startTime}`, overlaps);
        }
      }

      const created = await movieRepo.insertMovie(trx, movie);
      const genres = await movieRepo.ensureGenres(trx, movie.genres);
      await movieRepo.linkGenres(trx, created.movie_id, genres.map((g) => g.genre_id));
      await screeningRepo.insertScreenings(
        trx,
        screenings.map((s) => ({ ...s, movieId: created.movie_id })),
      );

      // Повертаємо повну створену сутність з пов'язаними даними
      return getMovieDetails(trx, created.movie_id);
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * СЦЕНАРІЙ ВИДАЛЕННЯ (м'яке видалення).
 * Знімає фільм з прокату: deleted_at = now(). Сам фільм, продані на нього квитки
 * і минулі сеанси залишаються для аналітики. Додатково очищує майбутні сеанси
 * без проданих квитків (фізичне видалення, бо вони вже не відбудуться).
 * Якщо на майбутні сеанси вже продано квитки, зняти фільм не можна.
 */
async function softDeleteMovie(movieIdRaw) {
  const movieId = v.parsePositiveInt(movieIdRaw, 'movieId');
  try {
    return await db.transaction(async (trx) => {
      // Песимістичне блокування рядка фільму: поки транзакція не завершилась,
      // ніхто не змінить фільм і не додасть до нього сеанс
      const movie = await movieRepo.findById(trx, movieId, { forUpdate: true });
      if (!movie) throw new NotFoundError(`Фільм ${movieId} не знайдено`);
      if (movie.deleted_at) throw new ConflictError(`Фільм ${movieId} вже знято з прокату`);

      const soldFuture = await screeningRepo.countFutureWithTickets(trx, movieId);
      if (soldFuture > 0) {
        throw new ConflictError(
          `Неможливо зняти фільм з прокату: на ${soldFuture} майбутніх сеансів уже продано квитки`,
        );
      }

      const removedScreenings = await screeningRepo.deleteFutureWithoutTickets(trx, movieId);
      const deleted = await movieRepo.softDelete(trx, movieId);
      return { ...deleted, removed_future_screenings: removedScreenings };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * ПРОСТИЙ SELECT 2: пошук фільмів у прокаті за частиною назви і/або жанром.
 * Знятих з прокату фільмів (deleted_at IS NOT NULL) у результатах немає.
 */
async function searchMovies(params = {}) {
  const { limit, offset } = v.parsePagination(params);
  const query = typeof params.search === 'string' ? params.search.trim() : '';
  const genre = typeof params.genre === 'string' ? params.genre.trim() : '';
  const result = await movieRepo.search(db, { query, genre, limit, offset });
  return { ...result, limit, offset };
}

async function getMovie(movieIdRaw) {
  const movieId = v.parsePositiveInt(movieIdRaw, 'movieId');
  return getMovieDetails(db, movieId);
}

module.exports = { createMovieWithSchedule, softDeleteMovie, searchMovies, getMovie };
