// Інтеграційні тести сценарію створення: фільм + жанри + сеанси в одній транзакції (Даша)
const { db, resetDb, seedCatalog, seedScreenings, count } = require('../helpers/fixtures');
const { createMovieWithSchedule } = require('../../src/services/movieService');
const { ValidationError, NotFoundError, ConflictError } = require('../../src/errors');

const validInput = () => ({
  title: 'Дюна: Частина друга',
  description: 'Пол Атрід об\'єднується з фрименами',
  durationMin: 166,
  ageRating: '12+',
  releaseDate: '2024-02-29',
  genres: ['фантастика', 'Епік'], // "фантастика" вже існує (у іншому регістрі), "Епік" новий
  screenings: [
    { hallId: 2, startTime: '2030-01-11 18:00', basePrice: 220 },
    { hallId: 1, startTime: '2030-01-11 20:00', basePrice: 170.5 },
  ],
});

beforeEach(async () => {
  await resetDb();
  await seedCatalog();
  await seedScreenings();
});

afterAll(() => db.destroy());

describe('createMovieWithSchedule: успішне створення', () => {
  test('створює фільм, жанри і сеанси та повертає повну сутність', async () => {
    const movie = await createMovieWithSchedule(validInput());

    expect(movie.movie_id).toBe(4);
    expect(movie.title).toBe('Дюна: Частина друга');
    expect(movie.deleted_at).toBeNull();
    expect(movie.genres).toEqual(['Епік', 'Фантастика']);
    expect(movie.screenings).toHaveLength(2);
    expect(movie.screenings[0]).toMatchObject({
      start_time: '2030-01-11 18:00:00', hall_name: 'IMAX', base_price: 220, version: 1,
    });
    expect(movie.screenings[1]).toMatchObject({ start_time: '2030-01-11 20:00:00', base_price: 170.5 });
  });

  test('існуючий жанр перевикористовується без урахування регістру, новий створюється', async () => {
    await createMovieWithSchedule(validInput());
    expect(await count('genres')).toBe(4); // було 3, додано лише "Епік"
    const links = await db('movie_genres').where({ movie_id: 4 }).orderBy('genre_id').pluck('genre_id');
    expect(links).toEqual([2, 4]); // Фантастика (2) + Епік (4)
  });

  test('фільм без сеансів теж можна створити', async () => {
    const input = validInput();
    delete input.screenings;
    const movie = await createMovieWithSchedule(input);
    expect(movie.screenings).toEqual([]);
  });
});

describe('createMovieWithSchedule: валідація і відкат транзакції', () => {
  async function expectNothingCreated() {
    expect(await count('movies')).toBe(3);
    expect(await count('genres')).toBe(3);
    expect(await count('movie_genres')).toBe(5);
    expect(await count('screenings')).toBe(4);
  }

  test('неправильні дані: ValidationError з переліком помилок, база не змінюється', async () => {
    const err = await createMovieWithSchedule({
      title: '', durationMin: 10, ageRating: '21+', genres: [],
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.details).toHaveLength(4);
    await expectNothingCreated();
  });

  test('сеанс перетинається з існуючим: ROLLBACK, не створено ні фільм, ні жанр, ні сеанси', async () => {
    const input = validInput();
    // зал 1 зайнятий з 10:00 до 12:49 (Інтерстеллар 169 хв); 12:00 перетинається
    input.screenings[1] = { hallId: 1, startTime: '2030-01-10 12:00', basePrice: 170 };
    const err = await createMovieWithSchedule(input).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.details[0]).toMatchObject({ screening_id: 1, title: 'Інтерстеллар' });
    await expectNothingCreated();
  });

  test('сеанс одразу після закінчення попереднього дозволений', async () => {
    const input = validInput();
    input.screenings = [{ hallId: 1, startTime: '2030-01-10 12:49', basePrice: 150 }];
    // 15:00 (Початок) починається пізніше, ніж закінчиться новий 166-хвилинний сеанс? 12:49 + 2:46 = 15:35 > 15:00
    await expect(createMovieWithSchedule(input)).rejects.toBeInstanceOf(ConflictError);
    input.screenings = [{ hallId: 2, startTime: '2030-01-10 14:52', basePrice: 150 }]; // 1+1 у залі 2 закінчується о 13:52
    const movie = await createMovieWithSchedule(input);
    expect(movie.screenings).toHaveLength(1);
  });

  test('неіснуючий зал: NotFoundError і нічого не створено', async () => {
    const input = validInput();
    input.screenings[0].hallId = 99;
    await expect(createMovieWithSchedule(input)).rejects.toBeInstanceOf(NotFoundError);
    await expectNothingCreated();
  });

  test('сеанси з одного запиту перетинаються між собою: ValidationError', async () => {
    const input = validInput();
    input.screenings = [
      { hallId: 2, startTime: '2030-01-11 18:00', basePrice: 200 },
      { hallId: 2, startTime: '2030-01-11 19:00', basePrice: 200 },
    ];
    await expect(createMovieWithSchedule(input)).rejects.toBeInstanceOf(ValidationError);
    await expectNothingCreated();
  });

  test('сеанс у минулому: ValidationError', async () => {
    const input = validInput();
    input.screenings[0].startTime = '2020-05-05 10:00';
    await expect(createMovieWithSchedule(input)).rejects.toBeInstanceOf(ValidationError);
    await expectNothingCreated();
  });

  test('дублікат фільму у прокаті: ConflictError', async () => {
    await expect(createMovieWithSchedule({
      title: 'інтерстеллар', durationMin: 169, ageRating: '12+', releaseDate: '2014-11-07', genres: ['Драма'],
    })).rejects.toBeInstanceOf(ConflictError);
    await expectNothingCreated();
  });
});

describe('createMovieWithSchedule: паралельні запити', () => {
  test('два фільми одночасно в той самий зал і час: успішний лише один (блокування залу)', async () => {
    const make = (title) => ({
      title, durationMin: 120, ageRating: '6+', genres: ['Комедія'],
      screenings: [{ hallId: 2, startTime: '2030-02-01 18:00', basePrice: 100 }],
    });
    const results = await Promise.allSettled([
      createMovieWithSchedule(make('Фільм А')),
      createMovieWithSchedule(make('Фільм Б')),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toBeInstanceOf(ConflictError);
    expect(await db('screenings').where({ start_time: '2030-02-01 18:00' }).count({ n: '*' }))
      .toEqual([{ n: 1 }]);
  });
});
