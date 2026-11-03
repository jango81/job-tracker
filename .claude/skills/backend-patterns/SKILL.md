---
name: backend-patterns
description: Backend design patterns for Job Tracker (Nest.js, TypeORM, PostgreSQL) - REST API design (resources, DTOs, pagination, error format, idempotency, OpenAPI), database patterns (N+1 query prevention, transactions, indexes, locking, migrations), caching strategies, authentication and authorization structure (guards, ownership scoping), rate limiting, and background jobs and queues. Use whenever designing or changing an endpoint, response shape, pagination, a TypeORM query or relation, a transaction, an index or migration, a slow query, caching, a guard or auth flow, throttling, scheduled or asynchronous work such as reminders or AI vacancy matching, or when asked how to structure backend code, even if the user does not say "pattern".
---

# Backend patterns

Patterns for the Nest.js + TypeORM + PostgreSQL backend. Each section says what the pattern is, why it matters here, and what to do in this project. Apply the sections that match the task; do not add machinery (cache, queue) that the task does not need. See `programming-principles` (YAGNI, KISS) before introducing any new infrastructure.

Related skills: `security-checklist` (the rules for auth, validation and rate limits), `backend-testing` (how to test these patterns), `logging` (what to log).

## When to use which section

| Task                                            | Sections          |
| ----------------------------------------------- | ----------------- |
| New or changed endpoint                         | 1, 4              |
| New query, relation, list endpoint              | 1 (pagination), 2 |
| Slow endpoint or query                          | 2, then 3         |
| Move card / anything touching several rows      | 2 (transactions)  |
| Login, guards, ownership checks                 | 4                 |
| Public or expensive endpoint                    | 5                 |
| Reminders, emails, AI vacancy matching, imports | 6                 |

## 1. API design patterns

**Resources and verbs.** Model nouns, not actions: `/api/v1/applications`, `/api/v1/applications/:id`. Use `GET` to read, `POST` to create, `PATCH` to partially update, `DELETE` to remove. A state change with its own rules gets a dedicated sub-resource instead of a generic update, because it has side effects that a plain field update must not trigger:

```
PATCH /api/v1/applications/:id/move   { "status": "interview", "boardOrder": 2 }
```

`status` and `board_order` change only here (see section 2, transactions). The plain `PATCH /applications/:id` DTO does not contain them.

**Versioning.** Put the version in the path (`/api/v1`) from the first endpoint with Nest's `app.enableVersioning` or a global prefix. Adding it later breaks every client.

**DTOs in, DTOs out.** Never accept or return TypeORM entities directly. Request DTOs are validated (`class-validator`, see `security-checklist` section 2); response DTOs choose exactly which fields leave the server, so adding a column or relation never leaks it by accident. Separate `CreateApplicationDto`, `UpdateApplicationDto` (use `PartialType` from `@nestjs/swagger`) and `ApplicationResponseDto`.

**Status codes.** `200` read/update, `201` create (with the created resource), `204` delete with no body, `400` validation, `401` unauthenticated, `404` missing or not owned, `409` conflict (for example a stale `board_order`), `422` only if you distinguish semantic errors, `429` throttled. Do not return `200` with an error body.

**One error format: RFC 9457 Problem Details.** A global exception filter returns an `application/problem+json` document (`type`, `title`, `status`, `detail`, `instance`) for every failure, so the frontend writes one error handler and branches on `type`. Services throw exceptions; they never build error bodies. The full spec, the problem type catalog and the Nest implementation are in `apps/api/docs/errors.md`. Read it before adding or changing any error response.

**Pagination, filtering, sorting.** Every list endpoint is bounded. Unbounded lists are a latency and memory problem that only appears with real data.

- Offset pagination (`?page=1&limit=20`, `limit` capped at, say, 100) is enough for tables and lists. Return `{ items, total, page, limit }`.
- The kanban board is different: it loads all of one user's active cards in one request, grouped by status, rather than paginating per column. A job search has tens to low hundreds of cards, so this is fine; cap it and revisit if it grows.
- Use cursor (keyset) pagination only for large, append-heavy feeds such as status history or a future activity log, where offset gets slow and unstable.
- Sort and filter fields come from an allowlist (`security-checklist` section 4).

**Idempotency and safe retries.** `GET`, `PUT` and `DELETE` are idempotent by definition; make `move` idempotent too by sending the target state (`status`, `boardOrder`), not a delta ("move down by one"). Repeating the request then gives the same result, which matters because the optimistic UI may retry. For a `POST` that must not duplicate (imports, payments-like actions), accept an `Idempotency-Key` header and store the key with the result.

**OpenAPI is the contract.** Annotate controllers and DTOs (`@ApiTags`, `@ApiOperation`, `@ApiProperty`, `@ApiResponse`, `@ApiBearerAuth`) so the generated spec matches reality. Prefer the `@nestjs/swagger` CLI plugin to avoid hand-writing every `@ApiProperty`. Document error responses too. The frontend can generate its types from the spec instead of duplicating them.

**Thin controllers.** A controller parses the request, calls one service method and shapes the response. Business rules (ownership, ordering, history) live in services, so they are reused and unit tested without HTTP.

## 2. Database patterns

### N+1 query prevention

The N+1 problem: one query loads N rows, then code runs one more query per row to load a relation. A board with 100 cards and per-card contact lookups becomes 101 queries.

```typescript
// Bad: 1 query for applications + N queries for contacts (lazy access in a loop)
const apps = await this.repo.find({ where: { userId } });
for (const app of apps) {
  app.contacts = await this.contactRepo.find({
    where: { applicationId: app.id },
  });
}
```

Fixes, in order of preference:

```typescript
// 1. Load the relation with the query (a JOIN)
const apps = await this.repo.find({
  where: { userId },
  relations: { contacts: true },
});

// 2. Query builder when you need control over columns, filters or ordering
const apps = await this.repo
  .createQueryBuilder('app')
  .leftJoinAndSelect('app.contacts', 'contact')
  .where('app.userId = :userId', { userId })
  .orderBy('app.boardOrder', 'ASC')
  .getMany();

// 3. When a JOIN would multiply rows (several one-to-many relations), batch with IN
const contacts = await this.contactRepo.find({
  where: { applicationId: In(apps.map((a) => a.id)) },
});
const byApplication = groupBy(contacts, (c) => c.applicationId); // 2 queries total
```

Rules of thumb:

- Never call a repository inside a `for`/`map` over query results. If you see `await` in a loop that hits the database, stop and batch.
- Avoid `eager: true` on relations: it joins every time, even where the data is unused. Load relations explicitly per use case. Avoid lazy relations (`Promise<…>` properties) for the same reason: they hide the query behind a property access.
- Joining two or more one-to-many relations in one query returns a Cartesian product. Use separate batched queries for the second relation.
- List endpoints need only summary fields. Use `select` or a dedicated projection (`getRawMany` or a lightweight DTO query) so the board does not drag large `notes` text into every card.
- Detect it, do not guess: enable TypeORM `logging: ['query']` in development, or count queries in an integration test (see below). A list endpoint's query count must not grow with the row count.

Test the guarantee by asserting a bounded query count (for example with a query-counting TypeORM `Logger`) on a seeded set of 20 applications; the count must equal the count with 2.

### Transactions

Use a transaction whenever several writes must succeed or fail together. Moving a card is the project's key case: update `status`, recalculate `board_order` for affected cards, and insert into `StatusHistory` atomically, so a failure never leaves a card in a new column with no history entry.

```typescript
async move(userId: string, id: string, dto: MoveApplicationDto) {
  return this.dataSource.transaction(async (manager) => {
    const application = await manager.findOne(Application, {
      where: { id, userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!application) throw new NotFoundException('Application not found');

    const previousStatus = application.status;
    // …recalculate board_order for the source and target columns with `manager`…
    application.status = dto.status;
    application.boardOrder = dto.boardOrder;
    await manager.save(application);
    await manager.insert(StatusHistory, { applicationId: id, from: previousStatus, to: dto.status });
    return application;
  });
}
```

- Do all work through the transaction's `manager`. A call through an injected repository inside the callback runs outside the transaction.
- Keep transactions short: no HTTP calls, no queue publishing, no waiting on slow work inside. Do that after commit.
- Verify ownership inside the transaction (the `where: { id, userId }` above), as in `security-checklist` section 3.
- Concurrency: two simultaneous moves in the same column can corrupt `board_order`. A `pessimistic_write` lock on the affected rows serializes them. Use optimistic locking (`@VersionColumn`) for user-edited records such as notes, to detect lost updates, and return `409` on conflict.
- For `board_order`, rewriting the order of one column's cards in a single `UPDATE` is simple and correct at this scale. Fractional ordering (a float or string rank between neighbors) avoids rewrites but needs periodic rebalancing; do not adopt it before it is needed.

### Schema, indexes and constraints

- Let the database enforce invariants: `NOT NULL`, foreign keys with an explicit `ON DELETE` (deleting an application removes its contacts and history), `UNIQUE` where duplicates are bugs, and `CHECK` or a native enum for `status`.
- Index what you filter and sort by. The hot query is "this user's applications, by status and order": a composite index `(user_id, status, board_order)` serves the board; add `(user_id, next_step_date)` for the overdue/upcoming view. Index foreign keys used in joins (`application_id` on contacts and history). Order composite columns equality-first, then range or sort.
- Do not index speculatively: each index slows writes. Confirm with `EXPLAIN (ANALYZE, BUFFERS)` on realistic data that the planner uses it.
- Use `timestamptz` for dates and times, UUID or bigint primary keys consistently, and snake_case column names with a naming strategy so entities stay camelCase.
- `next_step_date`: if it is a date without a time, use `date`; compare overdue/upcoming in one place (a service or SQL expression) so the board and any reminder job agree.

### Migrations and queries

- Schema changes go through migrations, generated and then reviewed by hand. `synchronize: true` is for throwaway local databases only.
- Make migrations safe to deploy: add a column as nullable or with a default, backfill, then add `NOT NULL`; create large indexes with `CREATE INDEX CONCURRENTLY` (needs a migration without a wrapping transaction).
- Prefer the repository and query builder; drop to raw SQL only for what they cannot express, always with parameters.
- Do work in the database that it does best: counts per status are `GROUP BY status`, not loading every row and counting in JavaScript.
- Bulk writes use `insert`/`upsert`/`createQueryBuilder().update()` instead of saving entities one at a time in a loop.
- Soft delete (`deletedAt`) only if the product needs undo or audit; it adds a filter to every query and unique-constraint complications.

## 3. Caching strategies

**Measure first.** For one user's board on PostgreSQL with the right indexes, a cache is usually unnecessary and adds an invalidation problem, the hardest part of caching. Fix N+1 and missing indexes before caching anything. Introduce a cache only for data that is expensive to compute or fetch **and** read much more often than it changes.

Candidates in this project, in order of value:

1. **HTTP caching of static or rarely changing responses** (the OpenAPI document, enum/metadata lists): `Cache-Control` and `ETag` headers cost nothing on the server. Do not send them on per-user data without `private`.
2. **Results of expensive external or AI calls** (vacancy parsing, LLM matching, link previews): cache by a hash of the input, with a long TTL, because the same vacancy gives the same result and each call costs money and seconds.
3. **Frontend cache** (TanStack Query): it already caches and revalidates server state. Set a sensible `staleTime` and invalidate the board query after a mutation rather than building server-side caching to compensate.
4. **Server-side cache of hot reads** (Redis or in-memory): last, and only after a measured need.

Pattern: **cache-aside**. Read the cache; on a miss load from the database and store with a TTL; on a write, delete the key (invalidate) rather than trying to update it.

```typescript
async getMatch(vacancyHash: string): Promise<MatchResult> {
  const key = `match:v1:${vacancyHash}`;
  const cached = await this.cache.get<MatchResult>(key);
  if (cached) return cached;
  const result = await this.matcher.compute(vacancyHash);
  await this.cache.set(key, result, 24 * 60 * 60 * 1000); // ttl in ms
  return result;
}
```

Rules:

- **Per-user data is keyed by user.** A key like `board:${userId}` is correct; a key without the user id serves one user's data to another, which is a data leak, not a bug. Never cache a response behind a shared key when it depends on the caller.
- **Every entry has a TTL**, even when you invalidate explicitly, so a missed invalidation heals itself.
- **Invalidate on the write path**, in the same service method that changes the data and after the transaction commits (invalidating before commit lets a concurrent read re-cache the old value).
- **Version your keys** (`v1`) so a change in the cached shape does not deserialize old entries into the new code.
- **Stampede protection** matters only for hot, expensive keys: lock or coalesce concurrent misses so one request recomputes.
- **A multi-instance deployment needs a shared store** (Redis); an in-process `Map` or the default in-memory `@nestjs/cache-manager` store is per instance and goes stale unevenly.
- Never cache errors for long, and never cache anything containing secrets or tokens.
- Test that data written through the API is visible on the next read, and that two users never see each other's cached data.

## 4. Authentication and authorization

`security-checklist` sections 3 and 6 hold the rules (ownership scoping, 404 for foreign records, password hashing, token and cookie settings). This section is how to structure the code so the rules are hard to forget.

**Authentication answers "who is calling"; authorization answers "may they do this".** Keep them separate:

- **Authentication** lives in a guard (`@nestjs/passport` with a JWT strategy, or a custom `CanActivate`). Register it globally with `APP_GUARD` and mark the few open routes with a `@Public()` decorator checked through `Reflector`, so a forgotten decorator fails closed.
- **Identity reaches handlers** through a `@CurrentUser()` param decorator that reads what the guard attached to `request.user`. Handlers and services receive `userId` as an argument; they never read it from the body or query.
- **Authorization** is ownership today and may be roles or sharing later. Keep it out of controllers: scope queries by `userId` in the service/repository layer, so the check happens in the same place as the data access and cannot be skipped by a new endpoint.

```typescript
// Service methods always take the acting user and put it into the query
findOneOwned(userId: string, id: string) {
  return this.repo.findOneBy({ id, userId }); // not found and not owned look identical
}
```

Patterns worth knowing:

- **Ownership scoping in one place.** If every service repeats `{ id, userId }`, wrap it in a small helper (`getOwnedOrFail`) that throws the unified `NotFoundException`. Prefer that to a clever global TypeORM subscriber that silently filters queries, which is hard to see and debug.
- **Roles and permissions.** If roles appear (for example an admin), use a `@Roles()` decorator with a `RolesGuard`. For per-resource rules ("only the owner or a collaborator"), use a policy function (`can(user, 'update', application)`) rather than scattering `if` checks. Do not build this before a second role exists.
- **Tokens.** Short-lived access token plus a refresh token that is stored hashed and rotated on use (reuse of an old refresh token revokes the family). Logout and password change invalidate refresh tokens.
- **Validate configuration at startup** (JWT secret present and long enough), so a misconfigured deployment fails to boot rather than issuing weak tokens.
- **Auth events are logged** (login failed, refresh reuse detected) without credentials or tokens, see `logging`.
- **Test it at the HTTP level**: no token gives 401; another user's record gives 404 and stays unchanged; an expired token gives 401.

## 5. Rate limiting

Rate limiting protects availability and slows abuse. Apply it in layers:

1. **Edge** (reverse proxy or CDN): coarse per-IP limits and request size limits. Cheapest place to reject traffic.
2. **Application** (`@nestjs/throttler`): a global default, with stricter limits on sensitive or expensive routes.
3. **Per-resource quotas** for costly features (AI matching calls per user per day), enforced in the service, because they are a product rule and not only a protection.

```typescript
ThrottlerModule.forRoot({
  throttlers: [
    { name: 'default', ttl: 60_000, limit: 100 },
    { name: 'auth', ttl: 60_000, limit: 5 },
  ],
});

@Throttle({ auth: { limit: 5, ttl: 60_000 } })   // login, registration, password reset
@Post('login')
login(@Body() dto: LoginDto) { /* … */ }

@SkipThrottle()                                  // health checks only
@Get('health')
health() { /* … */ }
```

Guidelines:

- **Choose the key deliberately.** Anonymous routes (login) are keyed by IP; for login also key by the target email, so one account cannot be brute-forced from many IPs. Authenticated routes are better keyed by user id (override `getTracker`) than by IP, since many users share an office or mobile IP.
- **Behind a proxy**, set Express `trust proxy` so the IP is the client's, not the proxy's, or all users share one bucket (see `security-checklist` section 7).
- **Multi-instance deployments** need a shared store (the Redis storage adapter for the throttler); with in-memory counters the effective limit is the limit times the number of instances.
- **Respond with `429 Too Many Requests` and a `Retry-After` header**, in the unified error format, so clients can back off. The frontend should surface a clear message and not retry in a tight loop.
- **Algorithm choice:** fixed window (what the throttler uses) is simple but allows a burst at window edges; sliding window or token bucket smooths it. Fixed window is enough here.
- Limit cost, not only count: cap page size, body size, and the number of items in bulk requests, since one heavy request can do the damage of many light ones.
- Test the limit: send `limit + 1` requests in an e2e test and assert the last is `429`. Reset or override the throttler in other tests so they do not trip it.

## 6. Background jobs and queues

Move work out of the request when it is slow, unreliable, or does not need to finish before the response: sending email or push reminders, AI vacancy matching, fetching and parsing a vacancy page, imports, periodic cleanups. Keep it in the request when the user needs the result immediately and it is fast; every queue adds infrastructure, failure modes and monitoring.

Choose the lightest tool that fits:

| Need                                                                             | Tool                                                                                       |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Run something at a fixed time on one instance (daily "next step" digest)         | `@nestjs/schedule` (`@Cron`)                                                               |
| Reliable async work with retries, delays, concurrency control, several instances | BullMQ via `@nestjs/bullmq` (needs Redis)                                                  |
| Work that must be published only if a DB transaction commits                     | Transactional outbox: write an `outbox` row in the same transaction, a worker publishes it |

`@Cron` runs on every instance, so with more than one replica a job fires several times. Either run schedulers in a single dedicated process, or have the cron job only enqueue a job with a deterministic `jobId` (BullMQ ignores duplicates), and do the real work in the queue.

```typescript
// Producer: enqueue after the transaction committed, pass identifiers not data
await this.reminders.add(
  'send-next-step-reminder',
  { applicationId },
  {
    jobId: `reminder:${applicationId}:${nextStepDate}`,
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: true,
  },
);

// Consumer
@Processor('reminders')
export class RemindersProcessor extends WorkerHost {
  async process(job: Job<{ applicationId: string }>) {
    const application = await this.repo.findOneBy({
      id: job.data.applicationId,
    });
    if (!application || application.reminderSentAt) return; // gone or already done: idempotent
    await this.mailer.send(/* … */);
    await this.repo.update(application.id, { reminderSentAt: new Date() });
  }
}
```

Principles:

- **Jobs are at-least-once, so handlers must be idempotent.** A job can run twice (retry after a crash, duplicate enqueue). Check state before acting, use a deterministic `jobId` or a "done" marker, and make the effect safe to repeat.
- **Pass ids, not payloads.** Put `applicationId` in the job and re-read current data in the worker. A copy of the data can be stale by the time the job runs, and it can put personal data (recruiter contacts, notes) into Redis. The worker must still scope by the owner when it acts on behalf of a user.
- **Retries with exponential backoff** for transient failures (network, third-party 5xx). Do not retry permanent failures (validation, not found): throw an unrecoverable error so the job fails fast.
- **Dead-letter handling.** Jobs that exhaust their attempts stay in the failed set; log them with the job id and reason, alert on the failed count, and have a way to inspect and re-run them. Never drop failures silently.
- **Timeouts and concurrency.** Give each job a time limit and set worker concurrency deliberately, so a slow third-party API cannot starve other queues. Use separate queues for work with different priority or cost (AI calls versus emails).
- **Enqueue after commit.** Queueing inside a transaction can run the job before the data is visible or after a rollback. Enqueue after the transaction returns, or use the outbox when losing the job is unacceptable.
- **Long, user-visible work needs a status.** For something like AI matching, return `202 Accepted` with a job or resource id, store the state (`pending`, `done`, `failed`), and let the frontend poll or refetch via TanStack Query. Do not hold the HTTP request open.
- **Graceful shutdown.** Enable Nest shutdown hooks so workers finish or release in-flight jobs on deploy.
- **Observability.** Log job start, success, failure and retry with job id and attempt number (never the personal payload), and expose queue depth and failure counts, see `logging`.
- **Test** the processor as a plain class with fakes (calling `process` twice must have the same effect as once), and keep the queue wiring itself to a thin integration test.

## Pre-merge checklist

Tick the lines that apply:

- [ ] Endpoint uses request and response DTOs, a documented OpenAPI contract and the unified error format
- [ ] List endpoints are bounded (page size cap) and sort/filter fields come from an allowlist
- [ ] No database call inside a loop; relations are loaded explicitly; query count does not grow with row count
- [ ] Multi-row changes run in one transaction through its `manager`, with ownership verified inside
- [ ] New filters and sorts have a supporting index, confirmed with `EXPLAIN` on realistic data
- [ ] Schema changes are a reviewed migration that is safe to deploy
- [ ] Any cache has a TTL, a user-scoped key where data is per-user, and invalidation after commit; the need was measured
- [ ] Auth is a global guard with explicit `@Public()` opt-outs; ownership is scoped in the query
- [ ] Sensitive and expensive routes have stricter rate limits and return `429` with `Retry-After`
- [ ] Background jobs are idempotent, carry ids rather than data, retry with backoff, and failures are visible
