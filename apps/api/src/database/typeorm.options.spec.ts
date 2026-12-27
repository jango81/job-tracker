import { DATABASE_CONNECT_TIMEOUT_MS } from '@/common/constants.js';
import { TypeOrmPinoLogger } from './typeorm.logger.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

const DATABASE_ENV = {
  POSTGRES_HOST: 'db.test',
  POSTGRES_PORT: 5433,
  POSTGRES_USER: 'job_tracker',
  POSTGRES_PASSWORD: 'db-password-for-tests',
  POSTGRES_DB: 'job_tracker_test',
  POSTGRES_TLS: false,
};

describe('buildTypeOrmOptions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('disables SSL when POSTGRES_TLS is off', () => {
    const options = buildTypeOrmOptions({
      ...DATABASE_ENV,
      POSTGRES_TLS: false,
    });

    expect(options.ssl).toBe(false);
  });

  it('enables SSL with certificate verification when POSTGRES_TLS is on', () => {
    const options = buildTypeOrmOptions({
      ...DATABASE_ENV,
      POSTGRES_TLS: true,
    });

    expect(options.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('disables synchronize and automatic migration runs', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
  });

  it('never installs PostgreSQL extensions on connect', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.installExtensions).toBe(false);
  });

  it('generates uuid columns with the built-in gen_random_uuid()', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.uuidExtension).toBe('pgcrypto');
  });

  it('passes host, port, username, password and database as separate fields', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options).toMatchObject({
      type: 'postgres',
      host: 'db.test',
      port: 5433,
      username: 'job_tracker',
      password: 'db-password-for-tests',
      database: 'job_tracker_test',
    });
  });

  it('does not set a connection url', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options).not.toHaveProperty('url');
  });

  it('loads compiled migrations from the migrations folder', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.migrations).toEqual([
      expect.stringMatching(/[\\/]migrations[\\/]\*\.js$/),
    ]);
  });

  it('disables TypeORM console logging, which would print query parameters', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.logging).toBe(false);
  });

  it('logs through the parameter-free pino logger', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.logger).toBeInstanceOf(TypeOrmPinoLogger);
  });

  it('limits the time to open a connection', () => {
    const options = buildTypeOrmOptions(DATABASE_ENV);

    expect(options.connectTimeoutMS).toBe(DATABASE_CONNECT_TIMEOUT_MS);
  });

  it('routes pool errors to the logger instead of the raw default handler', () => {
    const logPoolError = vi
      .spyOn(TypeOrmPinoLogger.prototype, 'logPoolError')
      .mockImplementation(() => {});
    const poolError = Object.assign(new Error('terminated'), {
      code: '57P01',
    });
    const options = buildTypeOrmOptions(DATABASE_ENV);

    options.poolErrorHandler?.(poolError);

    expect(logPoolError).toHaveBeenCalledWith(poolError);
  });
});
