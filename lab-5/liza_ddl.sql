
-- Лабораторна робота 5
-- Автор: Ліза
-- Нормалізація до третьої нормальної форми (3НФ)

-- 1. Таблиця клієнтів
CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE
        CHECK (email LIKE '%@%'),
    phone VARCHAR(20),
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- 2. Таблиця бронювань
CREATE TABLE bookings (
    booking_id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL
        REFERENCES customers(customer_id),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'cancelled')),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    expires_at TIMESTAMP NOT NULL
        CHECK (expires_at > created_at)
);

-- 3. Таблиця квитків
CREATE TABLE tickets (
    ticket_id SERIAL PRIMARY KEY,
    booking_id INTEGER NOT NULL
        REFERENCES bookings(booking_id) ON DELETE CASCADE,
    screening_id INTEGER NOT NULL
        REFERENCES screenings(screening_id),
    seat_id INTEGER NOT NULL
        REFERENCES seats(seat_id),
    price NUMERIC(8,2) NOT NULL
        CHECK (price >= 0),
    UNIQUE (screening_id, seat_id)
);

-- 4. Таблиця оплат
CREATE TABLE payments (
    payment_id SERIAL PRIMARY KEY,
    booking_id INTEGER NOT NULL UNIQUE
        REFERENCES bookings(booking_id),
    amount NUMERIC(10,2) NOT NULL
        CHECK (amount > 0),
    method VARCHAR(20) NOT NULL
        CHECK (method IN ('card', 'cash', 'apple_pay', 'google_pay')),
    paid_at TIMESTAMP NOT NULL DEFAULT now()
);
