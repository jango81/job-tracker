---
name: logging
description: General rules for logging in both backend and frontend code - what to log, which log levels and event types to use, where each applies, how to structure messages, and what must never be logged. Use whenever adding, reviewing or changing logging, error handling, request/response tracing or diagnostics, when deciding whether something should be logged and at which level, or when asked to make a flow observable or easier to debug, even if the user does not say "logging".
---

# Logging

Logs exist to answer one question quickly: **"what happened, to whom, and why?"** when something goes wrong in a place you cannot attach a debugger to. Every log line has a cost (noise, storage, risk of leaking data), so log what helps answer that question and nothing else.

## Principles

1. **Log events, not code execution.** Record that something meaningful happened (a request was handled, a state changed, an operation failed), not that line 42 ran.
2. **Every message must stand alone.** Someone reading it at 3 a.m. without the source code should understand what happened. Include the operation, the identifiers involved and the outcome.
3. **Log once, at the right place.** Log an error where it is handled, not at every layer it passes through. Repeated logging of the same failure produces duplicates that hide the real picture.
4. **Never log secrets or personal data** (see "What never to log").
5. **Logging must not change behavior.** It must not throw, block the main flow, or be required for correctness. A failing logger never breaks a feature.

## Log levels

Pick the level by **who must react and how fast**, not by how important the code feels.

| Level   | Meaning                                                                                             | Who reacts                          | Typical use                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `ERROR` | An operation failed and was not completed. Something is broken                                      | A human, soon (alerting)            | Unhandled exception, failed external call after retries, data inconsistency, failed startup                                     |
| `WARN`  | Something unexpected or degraded happened, but the operation still succeeded or was safely rejected | A human, eventually (review trends) | Retry that later succeeded, deprecated usage, fallback used, rejected suspicious input, repeated failed logins, nearing a limit |
| `INFO`  | A significant business or lifecycle event happened in normal operation                              | Nobody, used for history and audit  | App started/stopped, user registered, item created/moved/deleted, scheduled job finished, configuration loaded                  |
| `DEBUG` | Detail useful while diagnosing a problem                                                            | A developer investigating           | Intermediate values, branch decisions, query parameters, payload shapes. Off in production by default                           |
| `TRACE` | Very fine-grained step-by-step flow                                                                 | A developer, rarely                 | Entry/exit of functions, loop iterations. Usually off everywhere                                                                |

Rules of thumb:

- A **client mistake** (invalid input, not found, forbidden) is not an `ERROR` of the system. Use `INFO` or `WARN` at most, or no log at all if it is routine.
- If nobody would ever act on or read an `ERROR`, it is really a `WARN`. If everything is an `ERROR`, alerting becomes useless.
- If a message would fire thousands of times per minute in normal operation, it belongs at `DEBUG` or should be sampled/aggregated.

## Types of logs and where they apply

### Application / lifecycle logs

Start, stop, configuration summary (without secrets), version, connected dependencies, migrations applied, scheduled job start/finish with counts and duration.

- **Level:** `INFO` (failures: `ERROR`).
- **Where:** application bootstrap and shutdown, schedulers, background workers.

### Request / access logs

One entry per incoming request or user-triggered action: method/action, route, outcome (status), duration, correlation id, caller identity (id, not credentials).

- **Level:** `INFO` for normal, `WARN` for slow or client errors in bulk, `ERROR` for server failures.
- **Where:** a single central place (entry point or middleware/interceptor), never copy-pasted into every handler.
- **Frontend equivalent:** navigation and key user actions (page opened, form submitted, drag/drop completed) when they help reconstruct what the user did before a failure.

### Business / domain event logs

Meaningful state changes in the domain: created, updated, deleted, moved between states, imported, sent. Include entity id, actor id, and old to new value when relevant.

- **Level:** `INFO`.
- **Where:** the layer that owns the business rules (service/domain logic), after the change is successfully committed, not before.
- **Why:** they form the human-readable history of what the system did and help answer "who changed this and when".

### Error and exception logs

Failures with the full context needed to reproduce: operation, identifiers, input summary (not raw sensitive input), the exception with its stack trace and cause chain.

- **Level:** `ERROR` (or `WARN` if recovered).
- **Where:** at the boundary that finally handles the error (global error handler, top-level boundary, worker loop). Lower layers add context by wrapping/rethrowing, not by logging.
- **Frontend:** uncaught exceptions, unhandled promise rejections, failed API calls that the user saw as an error, rendering failures. Include the route/screen, the action the user attempted and the response status.

### Security / audit logs

Authentication success and failure, logout, token refresh failure, permission denied, access to another user's resource, password or role changes, administrative actions.

- **Level:** `INFO` for successful sensitive actions, `WARN` for denied or suspicious ones.
- **Where:** authentication and authorization layers, ownership checks.
- **Rule:** record _who_, _what_, _when_, _from where_, _result_. Never record the credential itself.

### Integration / outbound call logs

Calls to external systems (databases with slow queries, third-party APIs, queues, email): target, operation, duration, outcome, retry count.

- **Level:** `DEBUG` for successful routine calls, `WARN` for retries and slowness, `ERROR` for final failure.
- **Where:** the client or adapter that wraps the external system, so every caller benefits.

### Performance logs

Duration of operations that matter and thresholds that were exceeded: slow requests, slow queries, long-running jobs, slow page loads or interactions.

- **Level:** `WARN` when above a threshold, `DEBUG` otherwise.
- **Where:** the same central points as request logs and integration adapters. Log durations as numbers in a fixed unit.

### Debug / diagnostic logs

Temporary or switchable detail for investigating a specific problem: branch taken, computed values, state before and after.

- **Level:** `DEBUG`/`TRACE`.
- **Where:** wherever the investigation needs it. Remove ones that were only for a one-off investigation once it is solved, keep the ones that will help next time.

## Backend vs frontend

| Aspect                  | Backend                                            | Frontend                                                                                           |
| ----------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Where logs live         | Servers, collected centrally                       | User's device, invisible unless sent out                                                           |
| Trust                   | Source of truth                                    | Untrusted: users can tamper with or disable it                                                     |
| Main goal               | Operations, audit, debugging, alerting             | Detecting client-side failures the server never sees, understanding the user's path to a bug       |
| Verbosity in production | `INFO` and above                                   | `WARN`/`ERROR` only; `DEBUG` only in development                                                   |
| Delivery                | Written to stdout/files, shipped by infrastructure | Errors batched and sent to a collection endpoint or service, with rate limiting and de-duplication |

Frontend specifics:

- Never rely on the browser console in production as the log destination; nobody will see it. Send significant errors to the backend or an error-tracking service.
- Wrap logging behind one small module so the destination, level and redaction can change in one place and debug output can be disabled in production builds.
- Throttle and de-duplicate: a render loop or retry storm must not flood the collection endpoint.
- Attach context that the server cannot know: app version, route/screen, browser/device summary, the last few user actions.
- Backend remains the authority for audit and security events. Do not rely on client-reported logs for those.

Backend specifics:

- Write to standard output in a structured format and let the environment handle storage and rotation.
- Make the request/correlation id available to every log line produced while handling that request (see below).

## Message structure

- **Use structured, key-value context** rather than building sentences by concatenation. Prefer a fixed message plus fields: message `application moved`, fields `applicationId=42 from=SENT to=INTERVIEW userId=7`. This is searchable and aggregatable.
- **Use parameterized messages**, not string concatenation, so the cost is not paid when the level is disabled.
- **Keep message text constant and unique enough to search for.** Variable parts go into fields.
- **Be consistent in naming** of fields across the codebase (`userId`, not `user`, `uid` and `user_id` in different places) and use one timestamp format (UTC, ISO 8601).
- **Past tense for completed events** (`user registered`), **present or "failed to ..."** for failures (`failed to send email`). Start with lowercase, no trailing period, no emojis.
- **Language:** English, so logs are searchable and shareable.
- **Return the correlation id to the caller.** API error responses carry it as `requestId` (see `apps/api/docs/errors.md`), so a user report can be matched to the log lines. The response itself never contains the stack trace; that stays in the log.
- **Include the cause.** When logging an exception, pass the exception object itself so the stack trace and cause chain are preserved. Do not log only `e.getMessage()`-style text.

## Correlation

A single user action touches many log lines, and often several services (frontend to backend to database or other services). Without a shared identifier they cannot be joined.

- Generate a **correlation/request id** at the entry point (or accept one from the caller) and attach it to every log line in that flow automatically, not by passing it through every function by hand.
- Return it to the caller (for example in a response header or an error body) so a user report such as "it failed, id abc123" leads straight to the logs.
- The frontend should generate or forward the id for its requests and include it in client-side error reports.
- Also attach, where known: user id (not email), session id, app version, environment.

## What to log

- Start and end of significant operations, with outcome and duration.
- State transitions of important entities, with the actor.
- Every authentication and authorization decision that is denied, and sensitive successes.
- Every failure, with enough context to reproduce it.
- Retries, fallbacks, circuit-breaker state changes, rate-limit hits.
- Configuration and version at startup (non-sensitive values only).
- Slow operations above an agreed threshold.
- Unexpected but survivable situations (to be reviewed later).

## What never to log

Treat logs as a data store that many people and tools can read and that lives longer than expected.

- Passwords, tokens, API keys, session cookies, authorization headers, private keys, connection strings with credentials.
- Full payment data and other regulated identifiers.
- Personal data beyond what is necessary: emails, phone numbers, addresses, free-text notes. Log an internal id instead; if a value is truly needed, mask or hash it.
- Entire request or response bodies by default. Log selected fields, or a body only at `DEBUG` after redaction.
- Anything an attacker could use to forge input into the log: sanitize user-controlled strings (strip line breaks and control characters) before logging them, so one input cannot fake extra log lines.

Redact centrally (in the logging module or format layer) so a developer who forgets cannot leak a secret by accident.

## What not to log (noise)

- Success of trivial, high-frequency internal calls.
- The same error at every layer as it propagates.
- Logs inside tight loops or per-item logs for large batches (log a summary: count, duration, failures).
- Health-check and polling requests at `INFO`.
- "Entering method X" / "Leaving method X" outside `TRACE`.
- Messages with no identifiers (`error occurred`, `something went wrong`, `here`).
- Expected control flow as errors (a "not found" lookup that the code handles normally).

## Practical checklist

When adding or reviewing logging, check:

1. Does this line help answer "what happened, to whom, why"? If not, remove it.
2. Is the level chosen by who must react?
3. Does it carry identifiers (entity id, actor id, correlation id) and not secrets or personal data?
4. Is the message constant with variable data in fields?
5. Is an error logged exactly once, where it is handled, with its stack trace?
6. Is it placed in the layer that owns the knowledge (business events in business logic, request logs in the entry point, external calls in the adapter)?
7. Would it flood in a loop, retry storm or high-traffic path? If so, aggregate, sample or lower the level.
8. Is the operation observable end to end: can one id connect the client action, the server handling and the downstream calls?
9. If logging itself fails, does the main operation still work?
10. Is behavior covered by tests where logging is part of the contract (audit events, redaction)? Do not test debug-level wording.
