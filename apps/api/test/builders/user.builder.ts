import { User } from '@/users/entities/user.entity.js';

/** Id of the default test user. */
export const USER_ID = '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60';

/** Email of the default test user (lowercase, as stored). */
export const USER_EMAIL = 'jane.doe@example.com';

/** A placeholder hash in argon2id PHC format; never verified in tests that use it. */
export const USER_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g';

/** Creation time of the default test user. */
export const USER_CREATED_AT = new Date('2026-01-15T09:30:00.000Z');

/**
 * Builds a stored user with sensible defaults.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildUser(overrides: Partial<User> = {}): User {
  return Object.assign(new User(), {
    id: USER_ID,
    email: USER_EMAIL,
    passwordHash: USER_PASSWORD_HASH,
    createdAt: USER_CREATED_AT,
    updatedAt: USER_CREATED_AT,
    ...overrides,
  });
}
