// Міграція 002: індекси та службові стовпці для блокувань і м'якого видалення.

exports.up = async function (knex) {
  await knex.raw(`
    -- Оптимістичне блокування сеансів: номер версії рядка.
    -- Кожне оновлення збільшує version на 1; оновлення з застарілою версією відхиляється.
    ALTER TABLE screenings
        ADD COLUMN version    INTEGER   NOT NULL DEFAULT 1 CHECK (version > 0),
        ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT now();

    -- М'яке видалення фільмів: deleted_at вже є, додаємо час останньої зміни
    ALTER TABLE movies
        ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT now();

    -- Час останньої зміни бронювання (оплата, скасування)
    ALTER TABLE bookings
        ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT now();

    -- ===== Індекси =====

    -- Розклад: пошук сеансів за датою/часом і сортування за часом
    CREATE INDEX idx_screenings_start_time ON screenings (start_time);

    -- Зовнішній ключ screenings.movie_id: сеанси фільму, перевірка перед м'яким видаленням
    CREATE INDEX idx_screenings_movie_id ON screenings (movie_id);

    -- Список фільмів у прокаті: частковий індекс лише по невидалених фільмах
    CREATE INDEX idx_movies_active_title ON movies (title) WHERE deleted_at IS NULL;

    -- Зовнішній ключ tickets.booking_id: квитки бронювання, каскадне видалення
    CREATE INDEX idx_tickets_booking_id ON tickets (booking_id);

    -- Бронювання клієнта, відсортовані за часом створення
    CREATE INDEX idx_bookings_customer_created ON bookings (customer_id, created_at DESC);

    -- Очищення прострочених бронювань: частковий індекс лише по pending
    CREATE INDEX idx_bookings_pending_expires ON bookings (expires_at) WHERE status = 'pending';
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    DROP INDEX IF EXISTS idx_bookings_pending_expires;
    DROP INDEX IF EXISTS idx_bookings_customer_created;
    DROP INDEX IF EXISTS idx_tickets_booking_id;
    DROP INDEX IF EXISTS idx_movies_active_title;
    DROP INDEX IF EXISTS idx_screenings_movie_id;
    DROP INDEX IF EXISTS idx_screenings_start_time;

    ALTER TABLE bookings   DROP COLUMN IF EXISTS updated_at;
    ALTER TABLE movies     DROP COLUMN IF EXISTS updated_at;
    ALTER TABLE screenings DROP COLUMN IF EXISTS updated_at,
                           DROP COLUMN IF EXISTS version;
  `);
};
