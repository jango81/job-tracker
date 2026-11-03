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
  "type": "https://job-tracker.example/problems/application-not-found",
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
| `retryAfterSeconds` | `rate-limited`     | Mirrors the `Retry-After` header for convenience.                                                                                                              |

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
  "type": "https://job-tracker.example/problems/validation-error",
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
- `pointer` points into the request body (`#/contacts/0/email` for nested data). For a query or path parameter use `parameter` instead of `pointer`: `{ "parameter": "limit", "detail": "…" }`.
- Never echo the rejected value back; it may be personal data or an attack payload.

## Problem type catalog

The base URI is configured with `PROBLEM_TYPE_BASE_URL` (default `https://job-tracker.example/problems`, a placeholder until the project has a public domain). The URI does not have to resolve, but keep it stable. Ideally it later resolves to a page that describes the problem.

| `type` (suffix)         | Status | `title`                   | Used for                                                                                                                |
| ----------------------- | ------ | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `validation-error`      | 400    | Request validation failed | DTO validation, malformed ids, malformed JSON, unknown fields (whitelist)                                               |
| `unauthenticated`       | 401    | Authentication required   | Missing, invalid or expired token; failed login (one generic `detail`, never says which part was wrong)                 |
| `forbidden`             | 403    | Forbidden                 | Authenticated but not allowed, for a non-ownership reason (for example a role check). Not used for other users' records |
| `application-not-found` | 404    | Application not found     | Missing **or not owned** application                                                                                    |
| `resource-not-found`    | 404    | Resource not found        | Unknown route, or another entity that does not exist or is not owned                                                    |
| `conflict`              | 409    | Conflict                  | Version conflict (optimistic lock), stale `board_order`, unique-constraint violation mapped to a domain error           |
| `payload-too-large`     | 413    | Payload too large         | Body over the size limit                                                                                                |
| `rate-limited`          | 429    | Too many requests         | Throttled. Also sends the `Retry-After` header                                                                          |
| `internal-error`        | 500    | Internal server error     | Any unhandled exception. Generic `detail`                                                                               |
| `service-unavailable`   | 503    | Service unavailable       | Database or dependency down                                                                                             |

Add a specific type (for example `invalid-status-transition`) only when a client needs to react to it differently from the generic type for that status. Otherwise reuse the generic one.

## Implementation (Nest.js)

One global exception filter produces every problem document, so controllers and services only throw.

- **Services throw Nest `HttpException` subclasses** (`NotFoundException`, `ConflictException`, …) or a small domain exception that carries a `type` slug. They never build response bodies.
- **The filter** (`ProblemDetailsFilter`, `@Catch()` with no argument, registered with `APP_FILTER`) maps any thrown value to a problem document. Because it catches everything, it also handles non-`HttpException` errors and returns `internal-error` for them.
- **`ValidationPipe`** gets an `exceptionFactory` that converts `class-validator` errors into the `errors` array above.
- **`@nestjs/throttler`**: the filter maps `ThrottlerException` to `rate-limited` and sets `Retry-After`.
- **`requestId`** comes from the request-scoped correlation id (generated at the entry point or taken from an incoming `X-Request-Id`).

Sketch of the mapping core (no `any`; `unknown` is narrowed):

```typescript
interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  requestId: string;
  errors?: FieldProblem[];
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const problem = this.toProblem(exception, request);
    if (problem.status >= 500) {
      this.logger.error('Unhandled exception', exception); // stack stays in logs only
    }

    response
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }
}
```

`toProblem` returns the catalog entry for known exceptions and `internal-error` with a generic `detail` for everything else. Keep the catalog in one place (`problem-types.ts`: slug, status, title) so this document and the code cannot drift.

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
