// Маршрути аналітики
const express = require('express');
const ah = require('./asyncHandler');
const catalogAnalytics = require('../services/catalogAnalyticsService');

const router = express.Router();

// Частина Даші
// GET /analytics/hall-occupancy?from=2026-12-15&to=2026-12-31
router.get('/hall-occupancy', ah(async (req, res) => {
  res.json(await catalogAnalytics.hallOccupancy(req.query));
}));

// GET /analytics/top-movies-by-genre?limit=3
router.get('/top-movies-by-genre', ah(async (req, res) => {
  res.json(await catalogAnalytics.topMoviesByGenre(req.query));
}));

// Маршрути аналітики Лізи - в окремому файлі routes/salesAnalytics.js (див. LIZA_TASKS.md)

module.exports = router;
