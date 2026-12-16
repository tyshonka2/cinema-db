// Маршрути сеансів (частина Даші)
const express = require('express');
const ah = require('./asyncHandler');
const screeningService = require('../services/screeningService');

const router = express.Router();

// Розклад на дату: GET /screenings?date=2026-12-20&hallType=imax&limit=20&offset=0
router.get('/', ah(async (req, res) => {
  res.json(await screeningService.getSchedule(req.query));
}));

// Перенесення сеансу: PATCH /screenings/6  { "startTime": "2026-12-20 21:00", "hallId": 2, "version": 1 }
router.patch('/:id', ah(async (req, res) => {
  res.json(await screeningService.rescheduleScreening(req.params.id, req.body));
}));

module.exports = router;
