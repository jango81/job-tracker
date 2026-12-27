import { Session } from '@/auth/entities/session.entity.js';
import { USER_ID } from './user.builder.js';

/** Id of the default test session. */
export const SESSION_ID = '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12';

/** The default test session ends on this date. */
export const SESSION_EXPIRES_AT = new Date('2026-04-01T12:00:00.000Z');

/** Creation time of the default test session. */
export const SESSION_CREATED_AT = new Date('2026-03-01T12:00:00.000Z');

/**
 * Builds a stored session with sensible defaults.
 *
 * @param overrides - Fields that matter to the test, usually `refreshTokenHash`.
 */
export function buildSession(overrides: Partial<Session> = {}): Session {
  return Object.assign(new Session(), {
    id: SESSION_ID,
    userId: USER_ID,
    refreshTokenHash: '0'.repeat(64),
    previousRefreshTokenHash: null,
    expiresAt: SESSION_EXPIRES_AT,
    createdAt: SESSION_CREATED_AT,
    lastUsedAt: SESSION_CREATED_AT,
    userAgent: null,
    ip: null,
    ...overrides,
  });
}
