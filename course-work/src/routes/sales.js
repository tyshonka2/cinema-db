// Маршрути продажів (частина Лізи)
const express = require('express');
const ah = require('./asyncHandler');
const bookingService = require('../services/bookingService');

const router = express.Router();

// Бронювання місць: POST /bookings  { "customerId": 1, "screeningId": 6, "seatIds": [3, 4] }
router.post('/bookings', ah(async (req, res) => {
  res.status(201).json(await bookingService.createBooking(req.body));
}));

// Видалення прострочених неоплачених бронювань: DELETE /bookings/expired
// (оголошено до /bookings/:id..., щоб "expired" не сприймалося як id)
router.delete('/bookings/expired', ah(async (req, res) => {
  res.json(await bookingService.deleteExpiredBookings());
}));

// Оплата бронювання: POST /bookings/12/pay  { "method": "card" }
router.post('/bookings/:id/pay', ah(async (req, res) => {
  res.json(await bookingService.payBooking(req.params.id, req.body));
}));

// Бронювання клієнта: GET /customers/1/bookings?status=paid&limit=10&offset=0
router.get('/customers/:id/bookings', ah(async (req, res) => {
  res.json(await bookingService.getCustomerBookings(req.params.id, req.query));
}));

// Вільні місця сеансу: GET /screenings/6/free-seats
router.get('/screenings/:id/free-seats', ah(async (req, res) => {
  res.json(await bookingService.getFreeSeats(req.params.id));
}));

module.exports = router;
