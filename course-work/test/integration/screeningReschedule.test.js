// Інтеграційні тести сценарію оновлення: перенесення сеансу з оптимістичним блокуванням (Даша)
const { db, resetDb, seedAll } = require('../helpers/fixtures');
const { rescheduleScreening } = require('../../src/services/screeningService');
const { softDeleteMovie } = require('../../src/services/movieService');
const { ValidationError, NotFoundError, ConflictError } = require('../../src/errors');

beforeEach(async () => {
  await resetDb();
  await seedAll();
});

afterAll(() => db.destroy());

const getScreening = (id) => db('screenings').where({ screening_id: id }).first();

describe('rescheduleScreening: успішне оновлення', () => {
  test('переносить час і збільшує version', async () => {
    const updated = await rescheduleScreening(2, { startTime: '2030-01-10 18:00', version: 1 });
    expect(updated).toMatchObject({
      screening_id: 2,
      start_time: '2030-01-10 18:00:00',
      version: 2,
      previous_start_time: '2030-01-10 15:00:00',
    });
    expect((await getScreening(2)).version).toBe(2);
  });

  test('переносить у інший зал, якщо квитків ще не продано', async () => {
    const updated = await rescheduleScreening(2, { startTime: '2030-01-10 18:00', hallId: 2, version: 1 });
    expect(updated).toMatchObject({ hall_id: 2, hall_name: 'IMAX', previous_hall_id: 1 });
  });

  test('сеанс з проданими квитками можна перенести на інший час у тому самому залі', async () => {
    const updated = await rescheduleScreening(1, { startTime: '2030-01-09 10:00', version: 1 });
    expect(updated.start_time).toBe('2030-01-09 10:00:00');
  });
});

describe('rescheduleScreening: оптимістичне блокування', () => {
  test('застаріла версія: ConflictError, дані не змінено', async () => {
    await rescheduleScreening(2, { startTime: '2030-01-10 18:00', version: 1 });
    const err = await rescheduleScreening(2, { startTime: '2030-01-10 20:00', version: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.details).toEqual({ expectedVersion: 1, currentVersion: 2 });
    expect((await getScreening(2)).start_time).toBe('2030-01-10 18:00:00');
  });

  test('два адміністратори одночасно переносять сеанс з однією версією: успішний лише один', async () => {
    const results = await Promise.allSettled([
      rescheduleScreening(3, { startTime: '2030-01-10 16:00', version: 1 }),
      rescheduleScreening(3, { startTime: '2030-01-10 20:00', version: 1 }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toBeInstanceOf(ConflictError);
    const row = await getScreening(3);
    expect(row.version).toBe(2);
    expect(row.start_time).toBe(ok[0].value.start_time);
  });
});

describe('rescheduleScreening: перевірка поточного стану', () => {
  test('новий час перетинається з іншим сеансом у залі: ConflictError', async () => {
    // сеанс 1 у залі 1: 10:00-12:49; переносимо Початок (148 хв) на 11:00
    await expect(rescheduleScreening(2, { startTime: '2030-01-10 11:00', version: 1 }))
      .rejects.toBeInstanceOf(ConflictError);
    expect((await getScreening(2)).version).toBe(1);
  });

  test('зміна залу для сеансу з проданими квитками заборонена', async () => {
    const err = await rescheduleScreening(1, { startTime: '2030-01-10 18:00', hallId: 2, version: 1 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toMatch(/продано 2 квитк/);
  });

  test('минулий сеанс переносити не можна', async () => {
    await expect(rescheduleScreening(4, { startTime: '2030-01-10 22:00', version: 1 }))
      .rejects.toBeInstanceOf(ConflictError);
  });

  test('новий час у минулому: ValidationError', async () => {
    await expect(rescheduleScreening(2, { startTime: '2021-01-01 10:00', version: 1 }))
      .rejects.toBeInstanceOf(ValidationError);
  });

  test('фільм знято з прокату: перенесення заборонене', async () => {
    await softDeleteMovie(2); // знімає "Початок" і видаляє його майбутній сеанс без квитків (2)
    // сеанс, що залишився у фільму (наприклад, вставлений напряму в базу до зняття)
    await db('screenings').insert({ movie_id: 2, hall_id: 2, start_time: '2030-03-01 10:00', base_price: 100 });
    await expect(rescheduleScreening(5, { startTime: '2030-03-01 12:00', version: 1 }))
      .rejects.toThrow(/знято з прокату/);
  });

  test('неіснуючий сеанс або зал: NotFoundError', async () => {
    await expect(rescheduleScreening(999, { startTime: '2030-01-10 18:00', version: 1 }))
      .rejects.toBeInstanceOf(NotFoundError);
    await expect(rescheduleScreening(2, { startTime: '2030-01-10 18:00', hallId: 99, version: 1 }))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  test('без version або з неправильним часом: ValidationError', async () => {
    await expect(rescheduleScreening(2, { startTime: '2030-01-10 18:00' }))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(rescheduleScreening(2, { startTime: 'завтра', version: 1 }))
      .rejects.toBeInstanceOf(ValidationError);
  });
});
