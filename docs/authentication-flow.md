# Authentication flow

Last updated: 2026-11-09

A short summary of how a client signs in and stays signed in. It does not repeat the reference: token claims, cookie flags, rate limits, error cases and the full sequence diagram are in [apps/api/docs/authentication.md](../apps/api/docs/authentication.md), and the error responses are in [apps/api/docs/errors.md](../apps/api/docs/errors.md).

Entry points:

- `apps/api/src/auth/auth.controller.ts` (`AuthController`): `/api/v1/auth/register`, `login`, `refresh`, `logout`, `me`
- `apps/api/src/auth/auth.service.ts` (`AuthService`)
- `apps/api/src/auth/guards/jwt-auth.guard.ts` (`JwtAuthGuard`, a global guard)
- `apps/api/src/throttling/app-throttler.guard.ts` (`AppThrottlerGuard`, a global guard backed by Redis)

## Architecture

```text
 Client                                   API
 ------                                   ---
 Authorization: Bearer <access JWT> --->  AppThrottlerGuard (Redis, per IP)
 Cookie: refresh_token (auth paths) -->   JwtAuthGuard (skipped for @Public())
                                          Controller -> Service -> PostgreSQL
                                                         (users, sessions)
```

## Two tokens

| Token         | Form                                       | Lives in                                                        | Lifetime                                                      |
| ------------- | ------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Access token  | Signed JWT (`sub` = user, `sid` = session) | Client memory, sent as `Authorization: Bearer`                  | `JWT_ACCESS_TTL_SECONDS`, default 15 minutes                  |
| Refresh token | Random opaque string, not a JWT            | `HttpOnly; Secure; SameSite=Strict` cookie, path `/api/v1/auth` | Session lifetime `REFRESH_TOKEN_TTL_SECONDS`, default 30 days |

The server stores only the SHA-256 hash of the refresh token, in the `sessions` table (see [the data model](./data-model.md)). The access token is checked without a database query.

## Flow

1. **Register or log in.** The API creates a session row and returns an access token in the body and the refresh token in the cookie. Register answers `409` for a taken email; login answers the same `401` for an unknown email and a wrong password.
2. **Call the API.** The client sends the access token. `JwtAuthGuard` protects every route by default; only routes marked `@Public()` skip it. Handlers take the user id from the token (`@CurrentUser()`), never from the request, which is the basis of the per-user ownership checks.
3. **Refresh.** When the access token expires, the client calls `POST /api/v1/auth/refresh`. The refresh token is rotated: a conditional `UPDATE` replaces its hash, and the old token stops working at once. The session's absolute expiry does not move. Clients must run one refresh at a time (single-flight), because two parallel refreshes race and one gets `401`.
4. **Log out.** `POST /api/v1/auth/logout` needs only the cookie, deletes that session and always clears the cookie (`204`). The access token stays valid until it expires, so the client discards it.

Login, register, refresh and logout have their own strict rate limits per client IP; every other route allows 100 requests per minute.

## Related docs

- [apps/api/docs/authentication.md](../apps/api/docs/authentication.md): the full reference
- [Data model](./data-model.md): `users` and `sessions`
- [apps/api/docs/errors.md](../apps/api/docs/errors.md)
