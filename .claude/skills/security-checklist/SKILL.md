---
name: security-checklist
description: Security rules and review checklist for Job Tracker (Nest.js, TypeORM, PostgreSQL, React, Vite) - secrets and config, input validation with class-validator, per-user ownership checks (IDOR), authentication, SQL injection, XSS and unsafe vacancy links, CORS/CSRF, rate limiting, safe error responses, PII in logs, dependency audit and security tests. Use whenever adding or changing an endpoint, DTO, guard, authentication, config or environment variables, a database query, a user-supplied link or free-text field, CORS or HTTP headers, Docker/deployment setup, or when asked to check, harden or review something for security, even if the user does not say "security".
---

# Security checklist

Job Tracker stores private job-search data: companies, notes, vacancy links and recruiters' personal contacts. A leak or cross-user access is the main risk, so the rules below are ordered by how likely they are to matter here. Apply the sections relevant to the change; do not paste the whole list into every task.

This skill is the project-specific checklist. It is not the built-in `/security-review` command, which reviews a branch diff. When asked to review a diff, use that command and use this file as the standard to judge against.

## When to use which section

| Change                                | Sections   |
| ------------------------------------- | ---------- |
| New or changed endpoint               | 2, 3, 4, 7 |
| New DTO or entity field               | 2, 3, 5    |
| Auth, sessions, guards                | 3, 6       |
| New env variable, Docker, CI          | 1, 9       |
| Rendering user text or links in React | 5          |
| New dependency                        | 9          |

## 1. Secrets and configuration

- No secrets in source, tests, Dockerfiles or `docker-compose.yml`: DB password, JWT secret, cookie secret all come from environment variables.
- Commit `.env.example` with placeholder values only; keep real `.env*` files in `.gitignore`.
- Load config through `@nestjs/config` and validate it at startup (schema validation). The app must fail fast on a missing or weak secret instead of falling back to a default.
- Vite exposes every `VITE_*` variable to the browser. Never put a secret in one; the frontend only gets public values such as the API base URL.
- Never bake secrets into Docker images (`ARG`/`ENV` in a Dockerfile end up in image layers). Pass them at runtime.

## 2. Input validation

Every byte from the client is untrusted: body, query, params and headers.

- Register a global `ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true` and `transform: true`. Whitelisting strips unknown properties, which blocks mass assignment (a client sending `userId` or `status` in a create/update body).
- Describe every field with `class-validator` decorators and explicit limits (`@MaxLength` on company, notes and contact fields; `@IsEnum` for status; `@IsISO8601` for the next-step date). Unbounded text invites oversized payloads.
- Validate ids with `ParseUUIDPipe` (or the id type you use) so malformed ids return 400, not a database error.
- Set a request body size limit and cap page sizes on list endpoints.
- Fields the server owns (`userId`, `board_order`, timestamps, status history) must not exist in create/update DTOs. Status and `board_order` change only through the move operation.
- Use allowlists, not blocklists: validate against the values you accept.

### Vacancy links

The vacancy link is user-supplied and rendered as a clickable link, so `javascript:` or `data:` URLs become stored XSS.

```typescript
@IsUrl({ protocols: ['http', 'https'], require_protocol: true })
@MaxLength(2048)
vacancyUrl: string;
```

Validate on the backend (the frontend check is only UX). In React render it with `target="_blank" rel="noopener noreferrer"`.

## 3. Authorization: ownership of every record

This is the rule that matters most in this project, and it is in CLAUDE.md: **every endpoint checks that the application belongs to the authenticated user.** Skipping it means anyone can read or move anyone else's cards by guessing ids (IDOR).

- Take the user id from the authenticated request (a `@CurrentUser()` decorator over the guard result), never from the body, query or path.
- Put the owner in the query itself rather than loading first and comparing after:

```typescript
const application = await this.repo.findOne({ where: { id, userId } });
if (!application) {
  throw new NotFoundException('Application not found');
}
```

- Return **404**, not 403, for records that belong to someone else, so the API does not confirm that an id exists.
- The rule covers more than reads of a single card: list endpoints filter by `userId`; update, delete and move check ownership; related data (contacts, status history, notes) is reached only through an owned application; the move transaction verifies ownership inside the transaction before changing `status` and `board_order`.
- Apply the authentication guard globally and opt out explicitly with a `@Public()` decorator for the few open routes, so a forgotten decorator fails closed.
- Do not trust a hidden or disabled UI element as access control. The backend decides.

## 4. SQL injection

TypeORM parameterizes `find*` options, so the risk is in raw fragments.

- Use repository methods and query builder parameters. Never build SQL with template strings or concatenation:

```typescript
// Dangerous
qb.where(`app.company = '${company}'`);

// Safe
qb.where('app.company = :company', { company });
```

- Identifiers (column names for sorting) cannot be parameters. Map the client's sort field through an allowlist (`{ createdAt: 'created_at', nextStepDate: 'next_step_date' }`) before it reaches `orderBy`.
- Escape `%` and `_` in user input used in `ILIKE` searches, or the user controls the pattern.
- Migrations and seed scripts follow the same rule when they take values from outside.

## 5. XSS and unsafe rendering (React)

React escapes text by default. Keep it that way.

- Do not use `dangerouslySetInnerHTML` for notes, company names or recruiter fields. Render them as plain text. If rich text is ever added, sanitize with DOMPurify and an allowlist of tags.
- Do not build URLs or `href` values from user data without the scheme check from section 2.
- Never store tokens in `localStorage` when avoidable: any XSS can read them. Prefer an `HttpOnly; Secure; SameSite` cookie set by the API (see section 6).
- Send security headers from the API with `helmet`. For a Vite SPA served separately, set a Content-Security-Policy at the static host; avoid `unsafe-inline` and `unsafe-eval` in production.

## 6. Authentication, sessions, CSRF, CORS

The auth mechanism is a project decision that may not be made yet. Whatever is chosen:

- Hash passwords with `argon2` (or `bcrypt` with a sensible cost). Never store or log plain text; compare with the library's constant-time verify.
- Use one generic message for failed login ("Invalid email or password") so the API does not reveal which emails are registered.
- Short-lived access tokens, secret from config, explicit algorithm, and `exp` checked. If refresh tokens are used, store them hashed server-side and rotate them.
- If tokens live in cookies, set `HttpOnly`, `Secure` in production and `SameSite=Lax` or `Strict`. Cookie-based auth makes state-changing requests CSRF-prone, so combine `SameSite` with a CSRF token or a custom-header check. With an `Authorization: Bearer` header, CSRF does not apply, but the XSS rule in section 5 gets stricter.
- CORS: enable it with an explicit origin list from config (the web app origin). Never use `origin: true` or `*` together with credentials.

## 7. Rate limiting

- Add `@nestjs/throttler` with a global default.
- Use much stricter limits on login, registration and password reset to slow brute force.
- Remember that behind a reverse proxy the client IP comes from `X-Forwarded-For`; configure `trust proxy` correctly or every user shares one limit.

## 8. Errors, logging and personal data

- Use one global exception filter that returns RFC 9457 problem documents (spec and catalog: `apps/api/docs/errors.md`). Unexpected errors return a generic 500 message; the stack trace and the database error stay in server logs only.
- Do not leak internals through messages: no SQL text, constraint names, file paths or "user X exists".
- Recruiter names, emails and phone numbers are personal data. Do not log them, and never log passwords, tokens, cookies, `Authorization` headers or full request bodies. See the `logging` skill for the full list.

## 9. Dependencies, containers and deployment

- Run `pnpm audit` before releases and when adding a dependency. Treat high and critical findings as blockers unless the vulnerable path is unreachable, and note why.
- Commit `pnpm-lock.yaml`; install with `pnpm install --frozen-lockfile` in CI and Docker builds for reproducible builds.
- Prefer maintained, widely used packages. A new dependency is new attack surface, so check that it is needed (see `programming-principles`: YAGNI).
- PostgreSQL: use a dedicated application role with only the privileges it needs, not the superuser; do not publish the DB port to the host in production compose files; require TLS to the database outside local development.
- Containers: run as a non-root user, use a pinned slim base image, and keep `.env` and `.git` out of the build context via `.dockerignore`. See the `docker-expert` skill for details.
- Production traffic is HTTPS only. Redirect or reject plain HTTP at the proxy and add HSTS.
- TypeORM: `synchronize: true` must never run outside local development. Schema changes go through migrations only.

## 10. Security tests

Security rules that are not tested regress silently. Cover them with Vitest and `supertest` at the e2e/integration level (see `backend-testing`):

```typescript
it('returns 401 without a token', async () => {
  await request(app.getHttpServer()).get('/api/v1/applications').expect(401);
});

it("returns 404 when moving another user's application", async () => {
  await request(app.getHttpServer())
    .patch(`/api/v1/applications/${otherUsersApplicationId}/move`)
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ status: 'interview', boardOrder: 0 })
    .expect(404);
});

it('rejects a javascript: vacancy link', async () => {
  await request(app.getHttpServer())
    .post('/api/v1/applications')
    .set('Authorization', `Bearer ${userAToken}`)
    .send({ company: 'Acme', vacancyUrl: 'javascript:alert(1)' })
    .expect(400);
});
```

For every endpoint that takes an application id, keep at least these cases: no token returns 401, another user's record returns 404 and leaves the record unchanged, and invalid or extra fields return 400.

## Pre-merge checklist

Tick the lines that apply to the change:

- [ ] No secrets in code, config files, Docker files or `VITE_*` variables
- [ ] Every new endpoint is behind the auth guard and scopes data by the authenticated `userId`
- [ ] Other users' records return 404 and are covered by a test
- [ ] DTOs have validators with length limits; server-owned fields are not accepted from the client
- [ ] User-supplied URLs are restricted to `http`/`https`
- [ ] No string-built SQL; sort fields come from an allowlist
- [ ] No `dangerouslySetInnerHTML` with user data
- [ ] CORS origins are explicit; cookies (if used) are `HttpOnly`, `Secure`, `SameSite`
- [ ] Error responses are generic; logs contain no tokens, passwords or recruiter contacts
- [ ] `pnpm audit` shows no unaddressed high or critical issues; the lockfile is committed
