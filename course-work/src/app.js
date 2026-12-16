// Налаштування Express-застосунку: маршрути і обробка помилок
const express = require('express');
const { AppError, mapDbError } = require('./errors');

const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Частина Даші: каталог і розклад
app.use('/movies', require('./routes/movies'));
app.use('/screenings', require('./routes/screenings'));
app.use('/analytics', require('./routes/analytics'));

// Частина Лізи: клієнти і продажі (див. LIZA_TASKS.md). Розкоментувати, коли файли будуть створені:
// app.use('/', require('./routes/sales'));
// app.use('/analytics', require('./routes/salesAnalytics'));

app.use((req, res) => {
  res.status(404).json({ error: `Маршрут ${req.method} ${req.path} не знайдено` });
});

// Загальний обробник помилок: перетворює помилки на JSON з правильним HTTP-статусом
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Тіло запиту не є коректним JSON' });
  }
  const e = mapDbError(err);
  if (e instanceof AppError) {
    return res.status(e.status).json({ error: e.message, ...(e.details ? { details: e.details } : {}) });
  }
  console.error(err);
  return res.status(500).json({ error: 'Внутрішня помилка сервера' });
});

module.exports = app;
