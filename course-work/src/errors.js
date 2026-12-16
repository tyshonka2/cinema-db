// Класи помилок застосунку. Кожна має HTTP-статус, який повертає API.

class AppError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

// 400: неправильні вхідні дані
class ValidationError extends AppError {
  constructor(message, details) {
    super(message, 400, details);
  }
}

// 404: сутність не знайдено
class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404);
  }
}

// 409: конфлікт зі станом бази (зайнятий зал, застаріла версія, дублікат)
class ConflictError extends AppError {
  constructor(message, details) {
    super(message, 409, details);
  }
}

// Перетворює помилки PostgreSQL на зрозумілі помилки застосунку.
// Коди помилок: https://www.postgresql.org/docs/current/errcodes-appendix.html
function mapDbError(err) {
  if (err instanceof AppError) return err;
  switch (err.code) {
    case '23505': // unique_violation
      return new ConflictError('Запис з такими даними вже існує', { constraint: err.constraint });
    case '23503': // foreign_key_violation
      return new ValidationError('Посилання на неіснуючий запис', { constraint: err.constraint });
    case '23514': // check_violation
      return new ValidationError('Дані порушують обмеження бази', { constraint: err.constraint });
    case '23502': // not_null_violation
      return new ValidationError('Не заповнено обов\'язкове поле', { column: err.column });
    case '22P02': // invalid_text_representation (наприклад, текст замість числа)
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
      return new ValidationError('Неправильний формат даних');
    default:
      return err;
  }
}

module.exports = { AppError, ValidationError, NotFoundError, ConflictError, mapDbError };
