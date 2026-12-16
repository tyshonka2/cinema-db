// Обгортка для async-обробників Express: помилку з await передає в загальний обробник помилок
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
