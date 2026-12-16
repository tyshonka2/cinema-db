// Аналітичні запити по каталогу і розкладу (частина Даші).
// Сирий SQL з параметрами (?), бо тут CTE і віконні функції.

// Заповнюваність залів по сеансах за період.
// Бізнес-питання: які сеанси і зали заповнюються найкраще, а які йдуть напівпорожніми?
async function hallOccupancy(db, { from, to }) {
  const { rows } = await db.raw(
    `
    WITH hall_capacity AS (
        SELECT hall_id, COUNT(*) AS seats_total
        FROM seats
        GROUP BY hall_id
    ),
    screening_stats AS (
        SELECT s.screening_id,
               s.start_time,
               h.hall_id,
               h.name  AS hall_name,
               m.title AS movie,
               hc.seats_total,
               COUNT(t.ticket_id) AS tickets_sold,
               ROUND(100.0 * COUNT(t.ticket_id) / hc.seats_total, 1) AS occupancy_pct
        FROM screenings s
        JOIN halls h          ON h.hall_id  = s.hall_id
        JOIN movies m         ON m.movie_id = s.movie_id
        JOIN hall_capacity hc ON hc.hall_id = s.hall_id
        LEFT JOIN tickets t   ON t.screening_id = s.screening_id
        WHERE s.start_time >= ?::date
          AND s.start_time <  ?::date + INTERVAL '1 day'
        GROUP BY s.screening_id, s.start_time, h.hall_id, h.name, m.title, hc.seats_total
    )
    SELECT hall_name,
           screening_id,
           start_time,
           movie,
           tickets_sold,
           seats_total,
           occupancy_pct,
           ROUND(AVG(occupancy_pct) OVER (PARTITION BY hall_id), 1)        AS hall_avg_occupancy_pct,
           RANK() OVER (PARTITION BY hall_id ORDER BY occupancy_pct DESC)  AS rank_in_hall
    FROM screening_stats
    ORDER BY hall_name, rank_in_hall, start_time
    `,
    [from, to],
  );
  return rows;
}

// Топ-N фільмів у кожному жанрі за виторгом з оплачених квитків.
// Бізнес-питання: які фільми найуспішніші в кожному жанрі?
async function topMoviesByGenre(db, { limit }) {
  const { rows } = await db.raw(
    `
    WITH movie_sales AS (
        SELECT m.movie_id,
               m.title,
               -- рахуємо лише квитки з оплачених бронювань
               COUNT(t.ticket_id) FILTER (WHERE b.status = 'paid')            AS tickets_sold,
               COALESCE(SUM(t.price) FILTER (WHERE b.status = 'paid'), 0)     AS revenue
        FROM movies m
        LEFT JOIN screenings s ON s.movie_id = m.movie_id
        LEFT JOIN tickets t    ON t.screening_id = s.screening_id
        LEFT JOIN bookings b   ON b.booking_id = t.booking_id
        GROUP BY m.movie_id, m.title
    ),
    ranked AS (
        SELECT g.name AS genre,
               ms.title,
               ms.tickets_sold,
               ms.revenue,
               ROW_NUMBER() OVER (PARTITION BY g.genre_id ORDER BY ms.revenue DESC, ms.title) AS rank_in_genre,
               ROUND(100.0 * ms.revenue / NULLIF(SUM(ms.revenue) OVER (PARTITION BY g.genre_id), 0), 1)
                   AS share_of_genre_pct
        FROM movie_sales ms
        JOIN movie_genres mg ON mg.movie_id = ms.movie_id
        JOIN genres g        ON g.genre_id  = mg.genre_id
    )
    SELECT genre, rank_in_genre, title, tickets_sold, revenue, share_of_genre_pct
    FROM ranked
    WHERE rank_in_genre <= ?
    ORDER BY genre, rank_in_genre
    `,
    [limit],
  );
  return rows;
}

module.exports = { hallOccupancy, topMoviesByGenre };
