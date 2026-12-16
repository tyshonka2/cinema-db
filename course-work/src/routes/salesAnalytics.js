// Маршрути аналітики продажів (частина Лізи)
const express = require('express');
const ah = require('./asyncHandler');
const salesAnalytics = require('../services/salesAnalyticsService');

const router = express.Router();

// GET /analytics/revenue-by-month
router.get('/revenue-by-month', ah(async (req, res) => {
  res.json(await salesAnalytics.revenueByMonth());
}));

// GET /analytics/top-customers?limit=5
router.get('/top-customers', ah(async (req, res) => {
  res.json(await salesAnalytics.topCustomers(req.query));
}));

module.exports = router;
