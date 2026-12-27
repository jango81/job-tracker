import { buildRedisOptions } from './redis.options.js';

const REDIS_ENV = {
  REDIS_HOST: 'redis.test',
  REDIS_PORT: 6380,
  REDIS_PASSWORD: 'redis-password-for-tests',
  REDIS_DB: 1,
  REDIS_TLS: false,
};

describe('buildRedisOptions', () => {
  it('passes no tls option when REDIS_TLS is off', () => {
    const options = buildRedisOptions({ ...REDIS_ENV, REDIS_TLS: false });

    expect(options).not.toHaveProperty('tls');
  });

  it('passes an empty tls object when REDIS_TLS is on, which keeps certificate verification', () => {
    const options = buildRedisOptions({ ...REDIS_ENV, REDIS_TLS: true });

    expect(options.tls).toEqual({});
  });

  it('keeps the connection settings and the fail-fast options when TLS is on', () => {
    const options = buildRedisOptions({ ...REDIS_ENV, REDIS_TLS: true });

    expect(options).toMatchObject({
      host: 'redis.test',
      port: 6380,
      password: 'redis-password-for-tests',
      db: 1,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    });
  });

  it('keeps the connection settings and the fail-fast options when TLS is off', () => {
    const options = buildRedisOptions({ ...REDIS_ENV, REDIS_TLS: false });

    expect(options).toMatchObject({
      host: 'redis.test',
      port: 6380,
      password: 'redis-password-for-tests',
      db: 1,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    });
  });
});
