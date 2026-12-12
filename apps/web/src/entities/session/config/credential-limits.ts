/**
 * Limits of the sign-in and sign-up form. They mirror the API (`apps/api/docs/errors.md` and the
 * auth DTOs): the password minimum applies only to sign-up, the sign-in form accepts any length
 * up to the maximum.
 */
export const CREDENTIAL_LIMITS = {
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 128,
} as const;
