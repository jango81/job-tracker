import { z } from 'zod';
import { CREDENTIAL_LIMITS } from '@/entities/session';
import type { AuthMode } from './useAuthenticate';

/**
 * The sign-in and sign-up form. The limits come from the session entity's config, which mirrors
 * the API. The password minimum applies to sign-up only: a sign-in must never be refused by a rule
 * that only the account creation has.
 */
export function createAuthFormSchema(mode: AuthMode) {
  const email = z
    .string()
    .trim()
    .min(1, 'Enter your email.')
    .max(
      CREDENTIAL_LIMITS.emailMax,
      `Email must be at most ${CREDENTIAL_LIMITS.emailMax} characters.`,
    )
    .pipe(z.email('Enter a valid email address.'));

  const password =
    mode === 'sign-in'
      ? z
          .string()
          .min(1, 'Enter your password.')
          .max(
            CREDENTIAL_LIMITS.passwordMax,
            `Password must be at most ${CREDENTIAL_LIMITS.passwordMax} characters.`,
          )
      : z
          .string()
          .min(
            CREDENTIAL_LIMITS.passwordMin,
            `Use at least ${CREDENTIAL_LIMITS.passwordMin} characters.`,
          )
          .max(
            CREDENTIAL_LIMITS.passwordMax,
            `Password must be at most ${CREDENTIAL_LIMITS.passwordMax} characters.`,
          );

  return z.object({ email, password });
}

export type AuthFormValues = z.infer<ReturnType<typeof createAuthFormSchema>>;
