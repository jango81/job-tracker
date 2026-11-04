import { DATABASE_CONNECT_TIMEOUT_MS } from '../common/constants.js';
import { TypeOrmPinoLogger } from './typeorm.logger.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

const DATABASE_URL = 'postgres://user:password@localhost:5432/job_tracker';

describe('buildTypeOrmOptions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('disables synchronize and automatic migration runs', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
  });

  it('passes the connection string as url', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options).toMatchObject({ type: 'postgres', url: DATABASE_URL });
  });

  it('loads compiled migrations from the migrations folder', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options.migrations).toEqual([
      expect.stringMatching(/[\\/]migrations[\\/]\*\.js$/),
    ]);
  });

  it('disables TypeORM console logging, which would print query parameters', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options.logging).toBe(false);
  });

  it('logs through the parameter-free pino logger', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options.logger).toBeInstanceOf(TypeOrmPinoLogger);
  });

  it('limits the time to open a connection', () => {
    const options = buildTypeOrmOptions({ DATABASE_URL });

    expect(options.connectTimeoutMS).toBe(DATABASE_CONNECT_TIMEOUT_MS);
  });

  it('routes pool errors to the logger instead of the raw default handler', () => {
    const logPoolError = vi
      .spyOn(TypeOrmPinoLogger.prototype, 'logPoolError')
      .mockImplementation(() => {});
    const poolError = Object.assign(new Error('terminated'), {
      code: '57P01',
    });
    const options = buildTypeOrmOptions({ DATABASE_URL });

    options.poolErrorHandler?.(poolError);

    expect(logPoolError).toHaveBeenCalledWith(poolError);
  });
});
