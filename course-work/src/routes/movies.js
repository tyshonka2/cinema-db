// Маршрути фільмів (частина Даші)
const express = require('express');
const ah = require('./asyncHandler');
const movieService = require('../services/movieService');

const router = express.Router();

// Пошук фільмів у прокаті: GET /movies?search=інтер&genre=Фантастика&limit=10&offset=0
router.get('/', ah(async (req, res) => {
  res.json(await movieService.searchMovies(req.query));
}));

// Фільм з жанрами і сеансами: GET /movies/1
router.get('/:id', ah(async (req, res) => {
  res.json(await movieService.getMovie(req.params.id));
}));

// Створення фільму з жанрами і сеансами: POST /movies
router.post('/', ah(async (req, res) => {
  res.status(201).json(await movieService.createMovieWithSchedule(req.body));
}));

// Зняття фільму з прокату (м'яке видалення): DELETE /movies/1
router.delete('/:id', ah(async (req, res) => {
  res.json(await movieService.softDeleteMovie(req.params.id));
}));

module.exports = router;
