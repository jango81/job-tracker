import { describe, expect, it } from 'vitest';
import { createAuthFormSchema } from './auth-form.schema';

/** The first message the schema gives for these values, or undefined when they are valid. */
function firstMessage(
  mode: 'sign-in' | 'sign-up',
  values: { email: string; password: string },
): string | undefined {
  const result = createAuthFormSchema(mode).safeParse(values);
  return result.success ? undefined : result.error.issues[0]?.message;
}

const VALID_EMAIL = 'jane.doe@example.com';

describe('createAuthFormSchema', () => {
  describe('email', () => {
    it('trims the email before it is checked and sent', () => {
      const result = createAuthFormSchema('sign-in').safeParse({
        email: '  jane.doe@example.com  ',
        password: 'x',
      });

      expect(result.success && result.data.email).toBe(VALID_EMAIL);
    });

    it('asks for the email when it is empty or only spaces', () => {
      expect(firstMessage('sign-in', { email: '   ', password: 'x' })).toBe(
        'Enter your email.',
      );
    });

    it('rejects an address that is not an email', () => {
      expect(firstMessage('sign-in', { email: 'jane', password: 'x' })).toBe(
        'Enter a valid email address.',
      );
    });

    it('rejects an email longer than the API limit of 254 characters', () => {
      const tooLong = `${'a'.repeat(250)}@x.io`;

      expect(firstMessage('sign-in', { email: tooLong, password: 'x' })).toBe(
        'Email must be at most 254 characters.',
      );
    });

    it('accepts an email of exactly 254 characters', () => {
      const atLimit = `${'a'.repeat(242)}@example.com`;

      expect(atLimit).toHaveLength(254);
      expect(
        firstMessage('sign-in', { email: atLimit, password: 'x' }),
      ).toBeUndefined();
    });
  });

  describe('sign-in password', () => {
    it('asks for the password when it is empty', () => {
      expect(
        firstMessage('sign-in', { email: VALID_EMAIL, password: '' }),
      ).toBe('Enter your password.');
    });

    it('accepts a password shorter than 8 characters, which the API may have created earlier', () => {
      expect(
        firstMessage('sign-in', { email: VALID_EMAIL, password: 'abc' }),
      ).toBeUndefined();
    });

    it('rejects a password longer than 128 characters', () => {
      expect(
        firstMessage('sign-in', {
          email: VALID_EMAIL,
          password: 'p'.repeat(129),
        }),
      ).toBe('Password must be at most 128 characters.');
    });
  });

  describe('sign-up password', () => {
    it('asks for at least 8 characters', () => {
      expect(
        firstMessage('sign-up', { email: VALID_EMAIL, password: 'short7c' }),
      ).toBe('Use at least 8 characters.');
    });

    it('accepts exactly 8 characters', () => {
      expect(
        firstMessage('sign-up', { email: VALID_EMAIL, password: '12345678' }),
      ).toBeUndefined();
    });

    it('rejects a password longer than 128 characters', () => {
      expect(
        firstMessage('sign-up', {
          email: VALID_EMAIL,
          password: 'p'.repeat(129),
        }),
      ).toBe('Password must be at most 128 characters.');
    });
  });
});
