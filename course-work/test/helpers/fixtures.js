// Тестові дані. Кожен тест починає з чистої бази: resetDb() + потрібні фікстури.
// Дати: 2030 рік = "майбутнє", 2020 рік = "минуле", тому тести не залежать від сьогоднішньої дати.
const db = require('../../src/db');

async function resetDb() {
  await db.raw(`
    TRUNCATE payments, tickets, bookings, customers,
             screenings, seats, halls, movie_genres, movies, genres
    RESTART IDENTITY CASCADE;
  `);
}

// Каталог: 3 жанри, 2 зали по 6 місць, 3 фільми
async function seedCatalog() {
  await db('genres').insert([{ name: 'Драма' }, { name: 'Фантастика' }, { name: 'Комедія' }]); // id 1..3
  await db('halls').insert([
    { name: 'Зал 1', hall_type: 'standard' }, // hall 1
    { name: 'IMAX', hall_type: 'imax' },      // hall 2
  ]);
  const seats = [];
  for (const hallId of [1, 2]) {
    for (let r = 1; r <= 2; r += 1) {
      for (let s = 1; s <= 3; s += 1) {
        seats.push({ hall_id: hallId, row_number: r, seat_number: s, seat_type: r === 2 ? 'vip' : 'standard' });
      }
    }
  }
  await db('seats').insert(seats); // hall 1: seats 1..6, hall 2: seats 7..12

  await db('movies').insert([
    { title: 'Інтерстеллар', duration_min: 169, age_rating: '12+', release_date: '2014-11-07' }, // 1
    { title: 'Початок', duration_min: 148, age_rating: '12+', release_date: '2010-07-16' },      // 2
    { title: '1+1', duration_min: 112, age_rating: '16+', release_date: '2011-11-02' },          // 3
  ]);
  await db('movie_genres').insert([
    { movie_id: 1, genre_id: 2 },
    { movie_id: 2, genre_id: 1 },
    { movie_id: 2, genre_id: 2 },
    { movie_id: 3, genre_id: 1 },
    { movie_id: 3, genre_id: 3 },
  ]);
}

// Сеанси:
//  1: Інтерстеллар, зал 1, 2030-01-10 10:00 (майбутній, квитки будуть продані)
//  2: Початок,      зал 1, 2030-01-10 15:00 (майбутній, без квитків)
//  3: 1+1,          зал 2, 2030-01-10 12:00 (майбутній, без квитків)
//  4: Інтерстеллар, зал 2, 2020-01-01 18:00 (минулий, квитки продані)
async function seedScreenings() {
  await db('screenings').insert([
    { movie_id: 1, hall_id: 1, start_time: '2030-01-10 10:00', base_price: 150 },
    { movie_id: 2, hall_id: 1, start_time: '2030-01-10 15:00', base_price: 160 },
    { movie_id: 3, hall_id: 2, start_time: '2030-01-10 12:00', base_price: 180 },
    { movie_id: 1, hall_id: 2, start_time: '2020-01-01 18:00', base_price: 200 },
  ]);
}

// Продажі: клієнт 1 оплатив 2 квитки на сеанс 1 і 1 квиток на сеанс 4,
// клієнт 2 має неоплачене бронювання 1 квитка на сеанс 3
async function seedSales() {
  await db('customers').insert([
    { first_name: 'Олена', last_name: 'Коваленко', email: 'olena@example.com' },
    { first_name: 'Андрій', last_name: 'Шевченко', email: 'andrii@example.com' },
  ]);
  await db('bookings').insert([
    { customer_id: 1, status: 'paid', created_at: '2029-12-01 10:00', expires_at: '2029-12-01 10:15' },    // 1
    { customer_id: 1, status: 'paid', created_at: '2019-12-20 10:00', expires_at: '2019-12-20 10:15' },    // 2
    { customer_id: 2, status: 'pending', created_at: '2029-12-02 10:00', expires_at: '2029-12-02 10:15' }, // 3
  ]);
  await db('tickets').insert([
    { booking_id: 1, screening_id: 1, seat_id: 1, price: 150 },
    { booking_id: 1, screening_id: 1, seat_id: 2, price: 150 },
    { booking_id: 2, screening_id: 4, seat_id: 7, price: 200 },
    { booking_id: 3, screening_id: 3, seat_id: 8, price: 180 },
  ]);
  await db('payments').insert([
    { booking_id: 1, amount: 300, method: 'card', paid_at: '2029-12-01 10:05' },
    { booking_id: 2, amount: 200, method: 'cash', paid_at: '2019-12-20 10:05' },
  ]);
}

async function seedAll() {
  await seedCatalog();
  await seedScreenings();
  await seedSales();
}

async function count(table) {
  const [{ n }] = await db(table).count({ n: '*' });
  return n;
}

module.exports = { db, resetDb, seedCatalog, seedScreenings, seedSales, seedAll, count };
