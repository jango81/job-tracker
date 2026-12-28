# API error format

Every error response of the Job Tracker API follows [RFC 9457 (Problem Details for HTTP APIs)](https://www.rfc-editor.org/info/rfc9457/). This document is the single source of truth for that format: the shape, the catalog of problem types, and how it is implemented in the Nest.js API.

## Why

- One shape for every failure, so the frontend has a single error handler and never parses free text.
- A standard that clients, API gateways and tooling already understand (RFC 9457 obsoletes RFC 7807).
- Stable machine-readable identifiers (`type`) that stay the same when human-readable text changes.

## Response shape

Errors are returned with the media type `application/problem+json` and the matching HTTP status code.

```http
HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{
  "type": "https://job-tracker.example/errors/application-not-found",
  "title": "Application not found",
  "status": 404,
  "detail": "No application with the given id exists.",
  "instance": "/api/v1/applications/6f1c2d0e-3b1a-4c55-9a39-0d3f7f1e8a10",
  "requestId": "b7a1c0de-5a3e-4d8a-8d0a-2f6b9a1c4e77"
}
```

### Standard members (RFC 9457, section 3.1)

| Member     | Required here | Meaning                                                                                                                                                                                                    |
| ---------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`     | yes           | URI that identifies the problem type. It is the **stable identifier clients branch on**. Use `about:blank` only for plain HTTP errors that need no extra meaning (then `title` is the HTTP status phrase). |
| `title`    | yes           | Short, human-readable summary of the problem **type**. It is the same for every occurrence of that type.                                                                                                   |
| `status`   | yes           | The HTTP status code. Must equal the status of the response.                                                                                                                                               |
| `detail`   | optional      | Human-readable explanation of **this occurrence**. Safe to show to the user.                                                                                                                               |
| `instance` | yes           | URI reference for this occurrence. We use the request path.                                                                                                                                                |

### Extension members

RFC 9457 allows extra members. Clients must ignore extensions they do not know, so adding one is a backward-compatible change.

| Member              | When               | Meaning                                                                                                                                                        |
| ------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requestId`         | always             | The correlation id of the request. The same id is on every log line for that request (see the `logging` skill), so a user report can be traced to server logs. |
| `errors`            | `validation-error` | Array of field problems, see below.                                                                                                                            |
| `retryAfterSeconds` | `rate-limited`     | Whole seconds (at least 1) until the client may retry. Mirrors the `Retry-After` header for convenience.                                                       |

## Rules

1. **Every error response is a problem document.** No exceptions: validation errors, auth errors, 404s, 429s, unexpected 500s, and framework errors (unknown route, malformed JSON, body too large) all go through the same exception filter.
2. **`status` equals the HTTP status.** Never return `200` with a problem body.
3. **Clients branch on `type`, never on `title` or `detail`.** Those two can be reworded at any time. This includes our own frontend.
4. **`type` values are stable.** Once published a `type` is never renamed or reused for a different problem. Add a new type instead. Types are listed in the catalog below; adding an endpoint-specific error means adding a row there.
5. **`title` is constant per `type`.** Put occurrence-specific text in `detail`.
6. **No internals in any member.** No stack traces, SQL, constraint names, file paths, class names or "user X exists". Unexpected errors return `internal-error` with a generic `detail`; the real exception is logged server-side only (`logging` skill: log an error once, where it is handled, with its stack trace).
7. **Do not reveal existence.** A record that belongs to another user returns the same `404` problem as a missing record (`security-checklist`, section 3).
8. **Messages are English** (project convention).
9. **Send `Content-Type: application/problem+json`.** The `Accept` header does not change the error format.

## Validation errors

RFC 9457 section 3 shows validation problems as an extension. We use an `errors` array where each entry has a `detail` and a JSON Pointer to the offending field (`pointer`, RFC 6901 fragment form):

```json
{
  "type": "https://job-tracker.example/errors/validation-error",
  "title": "Request validation failed",
  "status": 400,
  "detail": "One or more fields are invalid.",
  "instance": "/api/v1/applications",
  "requestId": "b7a1c0de-5a3e-4d8a-8d0a-2f6b9a1c4e77",
  "errors": [
    { "pointer": "#/vacancyUrl", "detail": "vacancyUrl must be a URL address" },
    {
      "pointer": "#/company",
      "detail": "company must be shorter than or equal to 200 characters"
    }
  ]
}
```

- Report **all** invalid fields in one response, not only the first.
- `pointer` points into the request body (`#/contacts/0/email` for nested data). For a query or path parameter use `parameter` instead of `pointer`: `{ "parameter": "limit", "detail": "…" }`. **Not implemented yet:** only `pointer` is emitted.
- Never echo the rejected value back; it may be personal data or an attack payload.

## Problem type catalog

The base URI is configured with `ERROR_TYPE_BASE_URL` (default `https://job-tracker.example/errors`, a placeholder until the project has a public domain). The URI does not have to resolve, but keep it stable. Ideally it later resolves to a page that describes the problem.

| `type` (suffix)            | Status | `title`                   | Used for                                                                                                                                                                                                                        |
| -------------------------- | ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validation-error`         | 400    | Request validation failed | DTO validation, malformed ids, malformed JSON, unknown fields (whitelist)                                                                                                                                                       |
| `unauthenticated`          | 401    | Authentication required   | Missing, invalid or expired token; failed login (one generic `detail`, never says which part was wrong)                                                                                                                         |
| `forbidden`                | 403    | Forbidden                 | Authenticated but not allowed, for a non-ownership reason (for example a role check). Not used for other users' records. Also the answer to a request without the matching `X-Origin-Secret` header when `ORIGIN_SECRET` is set |
| `application-not-found`    | 404    | Application not found     | Missing **or not owned** application                                                                                                                                                                                            |
| `resource-not-found`       | 404    | Resource not found        | Unknown route, or another entity that does not exist or is not owned                                                                                                                                                            |
| `conflict`                 | 409    | Conflict                  | Version conflict (optimistic lock), stale `position`, unique-constraint violation mapped to a domain error, a full contact list of an application                                                                               |
| `payload-too-large`        | 413    | Payload too large         | Body over the size limit                                                                                                                                                                                                        |
| `vacancy-page-unavailable` | 422    | Vacancy page unavailable  | The page behind a vacancy link could not be read. The reason is never given                                                                                                                                                     |
| `vacancy-not-recognized`   | 422    | Vacancy not recognized    | The page was read, but no single vacancy with a company or a role was found                                                                                                                                                     |
| `rate-limited`             | 429    | Too many requests         | Throttled. Also sends the `Retry-After` header                                                                                                                                                                                  |
| `internal-error`           | 500    | Internal server error     | Any unhandled exception. Generic `detail`                                                                                                                                                                                       |
| `service-unavailable`      | 503    | Service unavailable       | Database or dependency down. Vacancy extraction also uses it when the feature is off, busy or used up for the day                                                                                                               |

Add a specific type (for example `invalid-status-transition`) only when a client needs to react to it differently from the generic type for that status. Otherwise reuse the generic one.

## Authentication errors

The auth endpoints (`/api/v1/auth/...`) and the global guard raise these catalog types. The flow itself (tokens, cookie, sessions, rate limits) is described in [authentication.md](./authentication.md).

- **`unauthenticated` (401)** is one generic problem for every authentication failure, so a response never says which check failed:
  - a missing, malformed, expired or wrongly signed access token, or one with invalid claims (detail `Authentication is required.`);
  - a failed login (detail `Invalid email or password.`). An unknown email and a wrong password return the same body, and the same argon2 work runs in both cases, so the timing does not reveal whether the account exists;
  - a missing, unknown, already rotated or expired refresh token. After a failed refresh the client must log in again.
- **`conflict` (409)** on registration with an email that already has an account. The detail is the generic `The email address cannot be registered.` and never echoes the email. Answering 409 still tells the caller that the email is registered: a deliberate trade-off between usability (a clear message on the sign-up form) and user enumeration. It is limited by the strict registration rate limit and documented in the OpenAPI description of `POST /auth/register`.
- **`rate-limited` (429)** with `Retry-After` and `retryAfterSeconds`. Limits per client IP: login, registration and vacancy extraction 5 per minute, refresh and logout 10 per minute, every other route 100 per minute. Counters live in Redis.
- **`service-unavailable` (503)** when Redis, the rate limit store, fails: rate limiting fails closed instead of letting requests through unlimited. `GET /api/v1/health` is not rate limited, so it still answers.

## Application errors

The application endpoints (`/api/v1/applications/...`) and the contacts list (`GET /api/v1/contacts`) raise these catalog types. The endpoints, validation rules and the position invariant are described in [applications.md](./applications.md).

- **`validation-error` (400)** for an invalid body (every invalid field in `errors[]`, including forbidden fields such as `userId` on any body, `position` on create and `PATCH /applications/:id`, or `status` on `PATCH /applications/:id`) and for a `:id` path parameter that is not a UUID. On `PATCH /applications/:id/move` it also covers a missing or unknown `status` and a `position` that is missing, negative, fractional, above 2147483647 or not a number.
- **`application-not-found` (404)** when the caller has no application with the id: it does not exist, was already deleted, or belongs to another user. All cases return the same body (detail `No application with the given id exists.`), so the response never reveals whether an id exists (rule 7). This includes `PATCH /applications/:id/move`; moving does not conflict with anything else, so it has no `409`; the only `409` of these routes is the contact limit (below). It also includes `GET /applications/:id/history`, where the ownership check runs before the history is read.
- **`resource-not-found` (404)** on `POST`, `DELETE` and `PATCH /applications/:id/move` when the caller's account was deleted after the access token was issued (detail `The account no longer exists.`). `GET` (including `GET /applications/:id/history`) and a plain `PATCH /applications/:id` return `application-not-found` instead, because the account's applications were deleted with it.
- **Recruiter contacts** (`/api/v1/applications/:id/contacts[/:contactId]`):
  - `validation-error` (400) for an invalid contact body (including `id`, `applicationId` or `userId` in the body, or a `null` name on `PATCH`) and for an `:id` or `:contactId` that is not a UUID.
  - `application-not-found` (404) when the caller has no application with `:id`, exactly as above. It is checked first, so a request for another user's application never reveals whether a contact exists.
  - `resource-not-found` (404) when the caller's application has no contact with `:contactId`: it does not exist, was deleted, or belongs to another application (of the same or another user). All cases have the same detail, `No contact with the given id exists.`
  - `conflict` (409) on `POST` when the application already has the maximum number of contacts (detail `An application can have at most 20 contacts.`).
- **`unauthenticated` (401)**, **`rate-limited` (429)** and **`service-unavailable` (503)** as for every protected route (see [Authentication errors](#authentication-errors)). No application route returns `403`: ownership failures are `404`. `GET /api/v1/board` (see [board.md](./board.md)) and `GET /api/v1/contacts` (see [applications.md, "Contacts list"](./applications.md#contacts-list)) have no path or body input and no `404`: they raise only these three types.

## Vacancy extraction errors

`POST /api/v1/applications/extract` and `GET /api/v1/applications/extract/availability` are described in [vacancy-extraction.md](./vacancy-extraction.md). Besides `validation-error` (400, `POST` only) and `unauthenticated` (401), they raise:

- **`vacancy-page-unavailable` (422)**, `POST` only (detail `The vacancy page could not be read.`). A dead link, an internal address, a `robots.txt` refusal and a page that is not HTML all get the same answer, so the response never reveals whether an internal address exists.
- **`vacancy-not-recognized` (422)**, `POST` only (detail `No single vacancy was found on the page.`): the page has too little text, is not one vacancy, or names neither a company nor a role.
- **`rate-limited` (429)** and **`service-unavailable` (503)** each cover several cases. Do not tell them apart by `detail` (rule 3); after such an error on `POST`, ask the availability endpoint:

| `POST` answer         | Availability answer             | Case                                                                                      |
| --------------------- | ------------------------------- | ----------------------------------------------------------------------------------------- |
| `rate-limited`        | `quota.remaining` is `0`        | The user's daily attempts are used up. `Retry-After` runs until midnight UTC              |
| `rate-limited`        | `quota.remaining` is above `0`  | The limit per minute of the client IP. `Retry-After` is at most a minute                  |
| `rate-limited`        | any `quota.remaining`           | The user already has an extraction running. `Retry-After` is `5`, and nothing is charged  |
| `service-unavailable` | `status` is `disabled`          | No model is configured                                                                    |
| `service-unavailable` | `status` is `unavailable-today` | The daily attempts of the whole application are used up until midnight UTC                |
| `service-unavailable` | `status` is `available`         | The model failed, the time limit passed or too many pages are waiting. The user can retry |
| `service-unavailable` | `service-unavailable`           | Redis is down                                                                             |

The two short `429` cases need no different handling: wait for `Retry-After` and offer a retry. When `quota.remaining` is `0`, a short `Retry-After` can mean that the last attempt is still running, so take the daily limit only when the wait runs until `quota.resetsAt`.

These `503` answers have no `Retry-After`. A model failure or a time limit normally returns the attempt, but only 5 times per user per UTC day; read `quota.remaining` instead of assuming it.

## Implementation (Nest.js)

One global exception filter produces every problem document, so controllers and services only throw.

- **Services throw `DomainException` subclasses**, never Nest `HttpException`s. A `DomainException` carries an `errorType` (`ErrorType` enum, one value per catalog row), an optional `detail` and optional standard error options; pass the original error as `cause` so the filter logs it (the cause is never sent to the client). Services never build response bodies.
- **Where exceptions live:** shared ones in `src/exceptions/generic/` (`ResourceNotFoundException`, `ResourceConflictException`, `RequestValidationException`, `RateLimitedException`, `DependencyUnavailableException`); module-specific ones in `src/<module>/exceptions/` (for example `ApplicationNotFoundException`). Only `ErrorType` and the catalog are central.
- **The catalog** (`ERROR_TYPES` in `error-types.ts`: status and title per `ErrorType`) is the single source of truth. It is a `Record<ErrorType, ...>`, so the compiler rejects a type without an entry.
- **The filter** (`ProblemDetailsFilter`, `@Catch()`, registered with `APP_FILTER` in `ExceptionsModule`) asks the injectable `ProblemDetailsMapper` (`map(exception, request)`, no I/O) and writes `application/problem+json`. It handles domain exceptions, Nest `HttpException`s (unknown route, malformed JSON), body parser errors (413), Postgres errors (`23505` becomes `conflict`, connection errors become `service-unavailable`) and everything else (`internal-error` with a generic `detail`). 5xx responses are logged once, with the stack, in the filter; 4xx are not logged as errors. For a `ClientDisconnectedError` (the client left before the answer) it writes and logs nothing.
- **`ValidationPipe`** uses `ValidationExceptionFactory.create` (wired in `app.setup.ts`) to turn `class-validator` errors into the `errors` array above.
- **`requestId`** is `req.id`, set by the request id middleware (taken from a valid incoming `X-Request-Id` or generated).
- **Caching:** every response, problem documents included, carries `Cache-Control: no-store` (`NoStoreMiddleware`), so the CDN in front of the API never stores them. The health report keeps the value Terminus sets, `no-cache, no-store, must-revalidate`, which also forbids storing. ETags are off.
- **Origin secret rejection:** with `ORIGIN_SECRET` set, the origin check (`src/common/middleware/`) raises `OriginSecretRejectedException`, a `forbidden` (403) with the default detail, before CORS, body parsing, rate limiting and guards. It goes to `next(err)`, so Nest delivers it to the global filter, and the problem document carries the same `requestId` as the rest of the request. Only `GET` and `HEAD` on `/api/v1/health/live` (exact path) are answered without the secret.
- **Exemption:** `GET /api/v1/health` keeps the Terminus report as the body of its 503, because probes read it. A small controller-level filter (`HealthReportFilter` in `src/health/`) handles only that failed report (whitelisted members `status`, `info`, `error`, `details`, logged at DEBUG with the status only). Any other failure on the health route is delegated to the global filter and is a problem document.
- **Logging:** a 5xx is logged once by the filter as structured fields (`status`, `errorType`, `requestId`, `instance`) plus the error object as `err`. What of the error is written is decided by `ErrorLogSerializer` (`src/logging/`), the `err` serializer of the pino logger, not by the filter. Rules of the serializer:
  - It never throws; a broken error becomes `{ "type": "unserializable" }`. A failing `logger.error` call in the filter never blocks the response.
  - Ordinary errors keep class, message (control characters removed, at most 500 characters) and stack frames. Database errors (TypeORM `QueryFailedError`, driver errors with a SQLSTATE, anything carrying `driverError`, `query`, `parameters` or constraint detail such as `detail`, `hint`, `table`, `constraint`) are reduced to class name, code and stack frames: no message, SQL, parameters or driver detail. This also applies to errors in `cause` (3 levels).
  - The stack is rebuilt from frame lines only (at most 50 frames of 300 characters). Class name and code are capped at 64 characters. Values that are not `Error`s are logged as their `typeof` only. `AggregateError.errors` are intentionally not serialized.
  - Errors are logged **only under the `err` key**. Never build an error message from a driver message or from user input; wrap the original instead: `new Error('Failed to save application', { cause })`.
  - pino-http wraps the serializer of its own error key: pino's standard serializer runs first, so our serializer would see only a plain object. The key is therefore renamed to `httpError`, where the result is fail-safe (`typeof` only), and the plain `err` key reaches `ErrorLogSerializer` as the real `Error`.
- **Lossy status mapping:** a Nest `HttpException` or middleware error without its own catalog type maps to the nearest one: other 4xx become `validation-error` (400) and 502/504 become `service-unavailable` (503); other 5xx become `internal-error`.
- **Database error knowledge** lives in one place: `PostgresErrorInspector` (`src/database/`, exported by `DatabaseModule`) with `isDatabaseError`, `codeOf`, `isUniqueViolation`, `isConnectionError` and `locationOf`, plus the `PostgresErrorCode` enum next to it. Reading the plain `code` of an error is neutral and lives in `ErrorCodeReader` (`src/common/utils/`), which the inspector and the Redis code share. The mapper, `ErrorLogSerializer` and `TypeOrmPinoLogger` all use it.
- **Postgres mapping so far:** only `23505` (`conflict`) and connection errors (`service-unavailable`). Other constraint or data errors (`22P02`, `23503`, `23502`) still give `internal-error`; map them when a feature needs it.
- **Validation limits:** `errors[]` holds at most 50 entries; `pointer` and `detail` are cut at 200 characters, pointer segments are percent-encoded, and an unknown property gets the fixed detail `Unknown field.`.
- **Rate limiting:** `RateLimitedException(retryAfterSeconds)` maps to `rate-limited` (429). Its `retryAfterSeconds` is rounded up to whole seconds and is at least 1; the mapper copies it into the problem document and the filter sends the same value in the `Retry-After` header (delay-seconds form, RFC 9110 section 10.2.3). A plain 429 `HttpException` still maps to `rate-limited`, but without the member or the header.
- **Dependency failures:** `DependencyUnavailableException` maps to `service-unavailable` (503) for a failed dependency outside the database mapping, for example Redis. Pass the original error as `cause`; it is logged as a 5xx and never reaches the response.
- **Default details:** a problem without its own `detail` gets a fixed, safe one per type (`ERROR_DETAILS` in `ProblemDetailsMapper`), for example `Authentication is required.` for `unauthenticated`, `You are not allowed to perform this action.` for `forbidden` and `Too many requests. Try again later.` for `rate-limited`. Every type has one except `application-not-found`, whose only exception always carries its own detail.

```text
src/exceptions/
  exceptions.module.ts          registers the filter, the mapper and the validation factory
  error-types.ts                ERROR_TYPES catalog
  exceptions.constants.ts       PROBLEM_CONTENT_TYPE (shared by filter and decorator)
  domain.exception.ts           DomainException
  enums/                        ErrorType
  generic/                      shared exceptions
  interfaces/                   one interface per file (ProblemDetails, FieldProblem, ...)
  problem-details.filter.ts     ProblemDetailsFilter (+ .mapper.ts: ProblemDetailsMapper)
  validation-exception-factory.ts  ValidationExceptionFactory
  dto/                          ProblemDetailsDto (OpenAPI schema)
  decorators/                   @ApiProblemResponses
```

### OpenAPI

Describe the error body once as a `ProblemDetailsDto` schema (media type `application/problem+json`) and attach it to endpoints with a small `@ApiProblemResponses(400, 401, 404)` decorator, so every endpoint documents its possible errors without repeating schemas.

## Frontend

- Parse the body as a problem document when `Content-Type` is `application/problem+json`. If it is not (a proxy returned HTML, the network failed), fall back to a generic client-side error.
- Map `type` to UI behavior: show `errors[]` next to the matching form fields for `validation-error`, redirect to login on `unauthenticated`, roll back the optimistic board update on any error and show `title`/`detail`, wait and offer retry on `rate-limited`.
- UI texts for known types live in the frontend. `detail` is a fallback, not the primary message.

## Testing

Cover the format at the e2e level (see the `backend-testing` skill):

- Each catalog type returned by a real request has the right `status`, `Content-Type: application/problem+json`, `type`, `title` and `instance`.
- `validation-error` lists every invalid field with its `pointer` and does not echo the rejected value.
- Another user's application returns `application-not-found` identical to a missing one.
- A forced unexpected exception returns `internal-error` and the response contains no stack trace or exception message.
- `rate-limited` includes the `Retry-After` header.
- The filter's mapping function is unit tested for each exception kind.

## References

- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/info/rfc9457/)
- [RFC 6901: JSON Pointer](https://www.rfc-editor.org/info/rfc6901/)
