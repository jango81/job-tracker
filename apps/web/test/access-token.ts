import { buildUser } from './msw/handlers/auth';

/** The user id of `buildUser()`, the subject of the access tokens tests use by default. */
export const TEST_USER_ID = buildUser().id;

function base64UrlJson(value: object): string {
  return btoa(JSON.stringify(value))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * An access token shaped like the API's JWT (`apps/api/src/auth/access-token.service.ts`):
 * `header.payload.signature` with `{ sub, sid }` in the payload. The signature part is `tag`, so
 * different tokens stay distinct and readable in a failing `Bearer …` assertion. It is not
 * signed: the client never verifies the signature.
 *
 * `tag` must use only base64url characters (letters, digits, `-`, `_`).
 */
export function buildAccessToken(
  tag: string,
  { sub = TEST_USER_ID }: { sub?: string } = {},
): string {
  const header = base64UrlJson({ alg: 'HS256', typ: 'JWT' });
  const payload = base64UrlJson({
    sub,
    sid: '9b2f4c1e-7a3d-4e8b-b1c6-2d5e8f0a1b3c',
  });
  return `${header}.${payload}.${tag}`;
}
