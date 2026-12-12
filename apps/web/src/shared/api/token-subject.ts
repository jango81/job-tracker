import { z } from 'zod';
import { parseResponse } from './parse-response';

/**
 * The part of the access token payload the client reads. Mirrors
 * `apps/api/src/auth/interfaces/access-token-payload.interface.ts`, where `sub` is the user id.
 */
const accessTokenPayloadSchema = z.object({ sub: z.uuid() });

/**
 * The user an access token belongs to: the `sub` claim of its JWT payload.
 *
 * The signature is not checked, and that is on purpose. The client never trusts the claim to grant
 * anything: it only compares the user of a new token with the user its token session started for,
 * and a mismatch can only end the session. The token comes straight from our own same-origin API.
 *
 * A token that is not a JWT, or whose payload has no user id, fails like any response that breaks
 * its contract: `parseResponse` logs the zod issues (never the token or the payload) and throws a
 * `ContractError`. `endpoint` names where the token came from, for example `'POST /auth/refresh'`.
 */
export function tokenSubject(token: string, endpoint: string): string {
  return parseResponse(
    accessTokenPayloadSchema,
    decodePayload(token),
    `${endpoint} access token`,
  ).sub;
}

/** The decoded JSON payload of a JWT, or undefined when the token is not one. */
function decodePayload(token: string): unknown {
  const parts = token.split('.');
  const payload = parts[1];
  if (parts.length !== 3 || payload === undefined || payload === '') {
    return undefined;
  }
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    return JSON.parse(atob(padded)) as unknown;
  } catch {
    return undefined;
  }
}
