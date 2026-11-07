import { ARGON2_OPTIONS } from './auth.constants.js';
import type { PasswordHashingOptions } from './interfaces/password-hashing-options.interface.js';
import { PasswordHasher } from './password-hasher.service.js';

/** Low cost so the tests run in milliseconds; production uses ARGON2_OPTIONS. */
const TEST_OPTIONS: PasswordHashingOptions = {
  memoryCost: 1024,
  timeCost: 1,
  parallelism: 1,
};

const PASSWORD = 'correct horse battery staple';
const WRONG_PASSWORD = 'correct horse battery stapler';

describe('PasswordHasher', () => {
  let hasher: PasswordHasher;

  beforeEach(() => {
    hasher = new PasswordHasher(TEST_OPTIONS);
  });

  describe('hash', () => {
    it('returns an argon2id PHC string with the configured cost', async () => {
      const passwordHash = await hasher.hash(PASSWORD);

      expect(passwordHash.startsWith('$argon2id$v=19$m=1024,t=1,p=1$')).toBe(
        true,
      );
    });

    it('uses a fresh salt, so the same password gives different hashes', async () => {
      const first = await hasher.hash(PASSWORD);

      const second = await hasher.hash(PASSWORD);

      expect(second).not.toBe(first);
    });
  });

  describe('verify', () => {
    it('returns true for the password that was hashed', async () => {
      const passwordHash = await hasher.hash(PASSWORD);

      const matches = await hasher.verify(passwordHash, PASSWORD);

      expect(matches).toBe(true);
    });

    it('returns false for a different password', async () => {
      const passwordHash = await hasher.hash(PASSWORD);

      const matches = await hasher.verify(passwordHash, WRONG_PASSWORD);

      expect(matches).toBe(false);
    });
  });

  describe('verifyDummy', () => {
    it('returns false after the dummy hash was prepared at startup', async () => {
      await hasher.onModuleInit();

      const matches = await hasher.verifyDummy(PASSWORD);

      expect(matches).toBe(false);
    });

    it('returns false when called before module initialization', async () => {
      const matches = await hasher.verifyDummy(PASSWORD);

      expect(matches).toBe(false);
    });
  });
});

describe('ARGON2_OPTIONS', () => {
  it('meets the OWASP argon2id minimum (19 MiB, 2 iterations, parallelism 1)', () => {
    expect(ARGON2_OPTIONS).toEqual({
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  });
});
