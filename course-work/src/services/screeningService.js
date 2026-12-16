// Бізнес-логіка: сеанси і розклад (частина Даші).
const db = require('../db');
const screeningRepo = require('../repositories/screeningRepository');
const { ValidationError, NotFoundError, ConflictError, mapDbError } = require('../errors');
const v = require('../validation/validators');

const HALL_TYPES = ['standard', 'imax', 'vip'];

/**
 * СЦЕНАРІЙ ОНОВЛЕННЯ (оптимістичне блокування).
 * Переносить сеанс на інший час і/або в інший зал.
 *
 * Клієнт передає version, яку він бачив, коли читав сеанс. UPDATE виконується
 * з умовою WHERE version = <передана>; якщо за цей час сеанс уже хтось змінив,
 * версія в базі більша, UPDATE не зачепить жодного рядка, і ми повертаємо 409.
 * Так два адміністратори не перезапишуть зміни один одного (race condition).
 *
 * Перевірки поточного стану перед оновленням:
 *   - сеанс існує і ще не почався;
 *   - фільм не знято з прокату;
 *   - новий час у майбутньому;
 *   - змінити зал можна лише, якщо на сеанс ще немає квитків (місця прив'язані до залу);
 *   - у новому залі в новий час немає іншого сеансу.
 */
async function rescheduleScreening(screeningIdRaw, input = {}) {
  const screeningId = v.parsePositiveInt(screeningIdRaw, 'screeningId');
  const expectedVersion = v.parsePositiveInt(input.version, 'version');
  const startTime = v.parseDateTime(input.startTime, 'startTime');
  const newHallId = input.hallId === undefined ? null : v.parsePositiveInt(input.hallId, 'hallId');

  try {
    return await db.transaction(async (trx) => {
      const current = await screeningRepo.findWithDetails(trx, screeningId);
      if (!current) throw new NotFoundError(`Сеанс ${screeningId} не знайдено`);

      const now = await screeningRepo.now(trx);
      if (current.start_time <= now) {
        throw new ConflictError('Сеанс уже почався або минув: переносити його не можна');
      }
      if (current.movie_deleted_at) {
        throw new ConflictError(`Фільм "${current.title}" знято з прокату`);
      }
      if (startTime <= now) {
        throw new ValidationError('Новий час сеансу має бути в майбутньому');
      }

      const hallId = newHallId ?? current.hall_id;
      if (hallId !== current.hall_id && current.tickets_sold > 0) {
        throw new ConflictError(
          `Не можна змінити зал: на сеанс уже продано ${current.tickets_sold} квитків на конкретні місця`,
        );
      }

      // Блокуємо цільовий зал, щоб паралельне створення/перенесення сеансу
      // не зайняло той самий час між перевіркою і UPDATE
      const [hall] = await screeningRepo.findHallsByIds(trx, [hallId], { forUpdate: true });
      if (!hall) throw new NotFoundError(`Зал ${hallId} не знайдено`);

      const overlaps = await screeningRepo.findOverlapping(trx, {
        hallId,
        startTime,
        durationMin: current.duration_min,
        excludeScreeningId: screeningId,
      });
      if (overlaps.length) {
        throw new ConflictError(`Зал ${hallId} зайнятий у час ${startTime}`, overlaps);
      }

      const updated = await screeningRepo.updateWithVersion(trx, screeningId, expectedVersion, {
        start_time: startTime,
        hall_id: hallId,
      });
      if (!updated) {
        const { version } = await screeningRepo.currentVersion(trx, screeningId);
        throw new ConflictError(
          'Сеанс уже змінив інший користувач. Оновіть дані і спробуйте ще раз',
          { expectedVersion, currentVersion: version },
        );
      }
      return { ...updated, hall_name: hall.name, previous_start_time: current.start_time, previous_hall_id: current.hall_id };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

/**
 * ПРОСТИЙ SELECT 1: розклад сеансів на дату.
 * JOIN screenings + movies + halls, фільтр за датою і типом залу,
 * сортування за часом, пагінація LIMIT/OFFSET. Фільми, зняті з прокату, не показуються.
 */
async function getSchedule(params = {}) {
  const date = v.parseDate(params.date, 'date');
  const { limit, offset } = v.parsePagination(params);
  const hallType = params.hallType || null;
  if (hallType && !HALL_TYPES.includes(hallType)) {
    throw new ValidationError(`hallType має бути одним з: ${HALL_TYPES.join(', ')}`);
  }
  const result = await screeningRepo.schedule(db, { date, hallType, limit, offset });
  return { ...result, date, limit, offset };
}

module.exports = { rescheduleScreening, getSchedule, HALL_TYPES };
