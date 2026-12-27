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

  it('verifies the server certificate and sends SNI from the host name when REDIS_TLS is on', () => {
    const options = buildRedisOptions({ ...REDIS_ENV, REDIS_TLS: true });

    expect(options.tls).toEqual({
      rejectUnauthorized: true,
      servername: 'redis.test',
    });
  });

  it.each(['10.0.0.5', '::1'])(
    'verifies the certificate but omits SNI for the IP address %s',
    (host) => {
      const options = buildRedisOptions({
        ...REDIS_ENV,
        REDIS_HOST: host,
        REDIS_TLS: true,
      });

      expect(options.tls).toEqual({ rejectUnauthorized: true });
    },
  );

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
