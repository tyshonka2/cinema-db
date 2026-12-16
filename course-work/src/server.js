// Точка входу: запуск HTTP-сервера
require('dotenv').config();
const app = require('./app');

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Cinema API працює на http://localhost:${port}`);
});
