// Заповнення бази демо-даними: npm run seed
// Очищує всі таблиці і вставляє дані з demo_data.sql
const fs = require('fs');
const path = require('path');

exports.seed = async function (knex) {
  await knex.raw(`
    TRUNCATE payments, tickets, bookings, customers,
             screenings, seats, halls, movie_genres, movies, genres
    RESTART IDENTITY CASCADE;
  `);
  const sql = fs.readFileSync(path.join(__dirname, 'demo_data.sql'), 'utf8');
  await knex.raw(sql);
};
