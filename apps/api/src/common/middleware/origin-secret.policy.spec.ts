import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

const ORIGIN_SECRET = 'origin-secret-for-unit-tests-0123456789';
const WRONG_ORIGIN_SECRET = 'origin-secret-for-unit-tests-9876543210';

/** Builds a policy from the given `ORIGIN_SECRET`, or without one when omitted. */
function buildPolicy(originSecret?: string): OriginSecretPolicy {
  return new OriginSecretPolicy(
    new ConfigService<EnvironmentVariables, true>({
      ORIGIN_SECRET: originSecret,
    }),
  );
}

describe('OriginSecretPolicy', () => {
  describe('when ORIGIN_SECRET is not configured', () => {
    it('reports the check as off', () => {
      expect(buildPolicy().isEnabled()).toBe(false);
    });

    it('matches no header, not even the empty one', () => {
      const policy = buildPolicy();

      expect(policy.matches('')).toBe(false);
      expect(policy.matches(undefined)).toBe(false);
    });
  });

  describe('when ORIGIN_SECRET is configured', () => {
    it('reports the check as on', () => {
      expect(buildPolicy(ORIGIN_SECRET).isEnabled()).toBe(true);
    });

    it('matches the exact secret', () => {
      expect(buildPolicy(ORIGIN_SECRET).matches(ORIGIN_SECRET)).toBe(true);
    });

    it('rejects a different secret of the same length', () => {
      const policy = buildPolicy(ORIGIN_SECRET);

      expect(policy.matches(WRONG_ORIGIN_SECRET)).toBe(false);
    });

    it('rejects a prefix of the secret', () => {
      const policy = buildPolicy(ORIGIN_SECRET);

      expect(policy.matches(ORIGIN_SECRET.slice(0, -1))).toBe(false);
    });

    it('rejects a missing header', () => {
      expect(buildPolicy(ORIGIN_SECRET).matches(undefined)).toBe(false);
    });

    it('rejects an empty header value', () => {
      expect(buildPolicy(ORIGIN_SECRET).matches('')).toBe(false);
    });

    it('rejects a repeated header given as an array', () => {
      const policy = buildPolicy(ORIGIN_SECRET);

      expect(policy.matches([ORIGIN_SECRET, ORIGIN_SECRET])).toBe(false);
    });

    it('rejects a repeated header that Node joins into one value', () => {
      const policy = buildPolicy(ORIGIN_SECRET);

      expect(policy.matches(`${ORIGIN_SECRET}, ${ORIGIN_SECRET}`)).toBe(false);
    });
  });
});
