import { createServer } from 'node:net';
import { Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { buildRedisOptions } from '@/redis/redis.options.js';
import { LogoClaims } from './logo-claims.js';

const USER_ID = 'user-1';
const OTHER_USER_ID = 'user-2';
const LOGO_KEY = 'a'.repeat(64);
const REDIS_PASSWORD = 'redis-password-for-tests';

/** The two commands the claims use, with expiry kept for the assertions. */
class FakeRedis {
  readonly ttlSeconds = new Map<string, number>();

  set(key: string, _value: string, _mode: 'EX', seconds: number) {
    this.ttlSeconds.set(key, seconds);
    return Promise.resolve('OK' as const);
  }

  exists(key: string) {
    return Promise.resolve(this.ttlSeconds.has(key) ? 1 : 0);
  }
}

function buildClaims(redis: object): LogoClaims {
  return new LogoClaims(
    redis as ConstructorParameters<typeof LogoClaims>[0],
    new ErrorCodeReader(),
    new TimeoutRunner(),
  );
}

/** A port that was just free, so nothing listens on it. */
async function findClosedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === 'string') {
    throw new Error('no TCP port');
  }
  return address.port;
}

/** A Redis command that never answers. */
function hang(): Promise<never> {
  return new Promise(() => {});
}

describe('LogoClaims', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('finds a claim the same user added', async () => {
    const claims = buildClaims(new FakeRedis());

    const added = await claims.add(USER_ID, LOGO_KEY);
    const found = await claims.has(USER_ID, LOGO_KEY);

    expect([added, found]).toEqual([true, true]);
  });

  it('does not count the claim of another user', async () => {
    const claims = buildClaims(new FakeRedis());
    await claims.add(OTHER_USER_ID, LOGO_KEY);

    const found = await claims.has(USER_ID, LOGO_KEY);

    expect(found).toBe(false);
  });

  it('expires a claim after 24 hours, set together with the value', async () => {
    const redis = new FakeRedis();
    const claims = buildClaims(redis);

    await claims.add(USER_ID, LOGO_KEY);

    expect([...redis.ttlSeconds]).toEqual([
      [`logo:claim:v1:${USER_ID}:${LOGO_KEY}`, 86_400],
    ]);
  });

  it.each(['add', 'has'] as const)(
    '%s returns false and warns without the logo key when Redis rejects',
    async (method) => {
      const failure = Object.assign(new Error(`secret ${REDIS_PASSWORD}`), {
        code: 'ECONNRESET',
      });
      const claims = buildClaims({
        set: () => Promise.reject(failure),
        exists: () => Promise.reject(failure),
      });

      const result = await claims[method](USER_ID, LOGO_KEY);

      expect(result).toBe(false);
      expect(warn.mock.calls).toEqual([
        [
          {
            msg: expect.stringContaining('logo claim'),
            userId: USER_ID,
            errorCode: 'ECONNRESET',
          },
        ],
      ]);
    },
  );

  it.each(['add', 'has'] as const)(
    '%s gives up on a hanging Redis after 2 seconds',
    async (method) => {
      vi.useFakeTimers();
      const claims = buildClaims({ set: hang, exists: hang });
      let result: boolean | undefined;

      const pending = claims[method](USER_ID, LOGO_KEY).then((value) => {
        result = value;
      });
      await vi.advanceTimersByTimeAsync(1999);
      const beforeLimit = result;
      await vi.advanceTimersByTimeAsync(1);
      await pending;

      expect([beforeLimit, result]).toEqual([undefined, false]);
      expect(warn).toHaveBeenCalledTimes(1);
    },
  );

  it('returns false quickly with a real client and no Redis', async () => {
    const redis = new Redis(
      buildRedisOptions({
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: await findClosedPort(),
        REDIS_PASSWORD,
        REDIS_DB: 0,
        REDIS_TLS: false,
      }),
    );
    redis.on('error', () => {});
    const claims = buildClaims(redis);
    const startedAt = performance.now();

    const found = await claims.has(USER_ID, LOGO_KEY);
    redis.disconnect();

    expect(found).toBe(false);
    expect(performance.now() - startedAt).toBeLessThan(1000);
  });
});
