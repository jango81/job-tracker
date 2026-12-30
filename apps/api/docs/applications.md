# Applications

Last updated: 2026-12-30

How the Job Tracker API stores and changes job applications, the cards of the kanban board: the data model, the validation rules, the CRUD, move and history endpoints, the list of all contacts, the position invariant and the per-user lock that keeps it consistent under concurrent requests. The error responses are described in [errors.md, "Application errors"](./errors.md#application-errors); this document does not repeat their bodies.

Entry points:

- `apps/api/src/applications/applications.module.ts` (`ApplicationsModule`): registers the three controllers, both services, the three mappers and the three entities (`Application`, `StatusHistoryEntry`, `RecruiterContact`); imports `BoardModule` for the board lock and the column positions and `CompanyLogosModule` for the logo attach
- `apps/api/src/applications/applications.controller.ts` (`ApplicationsController`): the `/api/v1/applications/...` endpoints
- `apps/api/src/applications/applications.service.ts` (`ApplicationsService`): create, read, update, move and delete, with the board transactions
- `apps/api/src/company-logos/logo-attacher.ts` (`LogoAttacher.attach`): saves the logo that waits for a `logoDraftId`, under the 3 s limit, and never rejects; see [Logo](#logo)
- `apps/api/src/common/utils/company-name-matcher.ts` (`CompanyNameMatcher`): decides whether a company name change keeps the logo
- `apps/api/src/applications/recruiter-contacts.controller.ts` (`RecruiterContactsController`): the `/api/v1/applications/:id/contacts/...` endpoints
- `apps/api/src/applications/recruiter-contacts.service.ts` (`RecruiterContactsService`): create, update and delete of recruiter contacts, and the reads of the contacts of one application and of all applications
- `apps/api/src/applications/contacts.controller.ts` (`ContactsController`): `GET /api/v1/contacts`, the contacts of all applications of the user
- `apps/api/src/board/board.module.ts` (`BoardModule`): provides and exports `BoardLockService` and `BoardPositionService` and serves `GET /api/v1/board` (see [board.md](./board.md)); imported by `ApplicationsModule`
- `apps/api/src/board/board-lock.service.ts` (`BoardLockService.lock`): takes the per-user board lock and turns a missing user into `ResourceNotFoundException`
- `apps/api/src/board/board-position.service.ts` (`BoardPositionService`): positions inside a board column
- `apps/api/src/users/users.service.ts` (`UsersService.lockForBoardChange`): the lock query on the `users` row, used by `BoardLockService`
- `apps/api/src/applications/applications.constants.ts`: routes, default status, limits (including `RECRUITER_CONTACT_LIMITS`) and formats
- `apps/api/src/applications/entities/application.constraints.ts`: constraint names of `applications` and the shared status enum name
- `apps/api/src/applications/entities/status-history.constraints.ts`: foreign key and index names of `status_history`
- `apps/api/src/applications/entities/recruiter-contact.constraints.ts`: foreign key, index and check names of `recruiter_contacts`
- `apps/api/src/common/validation/text-patterns.ts`: single-line and multi-line text patterns and their messages
- `apps/api/src/common/decorators/is-web-link.decorator.ts` (`IsWebLink`): the shared http(s) link validation; the allowed schemes are `WEB_LINK_PROTOCOLS` in `apps/api/src/common/validation/web-link.ts`

## Overview

- An **application** belongs to exactly one user and sits in one board column (`status`) at one position (`position`).
- Every query is scoped by the user id from the access token (`@CurrentUser()`), never by a user id from the request. A missing application and another user's application return the same `404 application-not-found`.
- Board writes (create, delete and move) run in one transaction that first locks the user's row, so positions stay dense (0..n-1) per user and column.
- Creating an application also writes its first status history entry in the same transaction.

```text
 Client                                    API (Nest.js)
 ------                                    ------------------------------------------------
 Authorization: Bearer <JWT>  ---------->  AppThrottlerGuard -> JwtAuthGuard -> ValidationPipe
                                               |
                                           ApplicationsController   (ParseUUIDPipe on :id)
                                               |
                                           ApplicationsService ---- ApplicationMapper (DTO <-> entity)
                                               |        \
                                               |         \--- BoardLockService.lock (BoardModule)
                                               |                  |
                                               |              UsersService.lockForBoardChange --> users (row lock)
                                               |
                                           BoardPositionService (BoardModule: nextPosition, moveCard, closeGap)
                                               |
                                           applications, status_history (TypeORM)
```

## Data model

### `applications`

Entity `Application` (`apps/api/src/applications/entities/application.entity.ts`), migration `apps/api/src/database/migrations/1794091937981-CreateApplications.ts`. Internal only: the API returns `ApplicationResponseDto`, never the entity.

The column and the response field were named `board_order` / `boardOrder` before migration `RenameBoardOrderToPosition1794160257480`.

| Column            | Type                                               | Notes                                                                                                                        |
| ----------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `uuid`, primary key                                | Assigned by the app before the insert; `gen_random_uuid()` is a fallback                                                     |
| `user_id`         | `uuid`, not null                                   | Foreign key to `users.id`, `ON DELETE CASCADE`                                                                               |
| `company`         | `varchar(200)`, not null                           | Not blank (`CHECK`)                                                                                                          |
| `role`            | `varchar(200)`, not null                           | Not blank (`CHECK`)                                                                                                          |
| `vacancy_url`     | `varchar(2048)`, nullable                          | When set, must start with `http://` or `https://` (`CHECK`)                                                                  |
| `status`          | `application_status`, not null, default `wishlist` | The board column                                                                                                             |
| `position`        | `integer`, not null                                | Zero-based position in the column; not negative (`CHECK`)                                                                    |
| `notes`           | `varchar(10000)`, nullable                         | Free multi-line text                                                                                                         |
| `next_step_at`    | `timestamptz`, nullable                            | When the next step happens                                                                                                   |
| `next_step_label` | `varchar(200)`, nullable                           | What the next step is, for example "Technical interview"                                                                     |
| `created_at`      | `timestamptz`, not null, default `now()`           |                                                                                                                              |
| `logo_key`        | `char(64)`, nullable                               | SHA-256 hex of the stored company logo, 64 lowercase characters; `null` when there is no logo. Never returned, see `logoUrl` |
| `updated_at`      | `timestamptz`, not null, default `now()`           | Set by TypeORM on update; kept when a card only moves up (see below)                                                         |

Constraints (names in `entities/application.constraints.ts`):

| Name                                     | Rule                                                                                                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UQ_applications_user_status_position`   | `UNIQUE (user_id, status, position) DEFERRABLE INITIALLY IMMEDIATE`: no two cards of one user share a position in a column. Its btree index also serves the board query and the cascade from `users` |
| `CHK_applications_position_non_negative` | `position >= 0`                                                                                                                                                                                      |
| `CHK_applications_company_not_blank`     | `btrim(company) <> ''`                                                                                                                                                                               |
| `CHK_applications_role_not_blank`        | `btrim(role) <> ''`                                                                                                                                                                                  |
| `CHK_applications_vacancy_url_http`      | `vacancy_url ~* '^https?://'` (a `NULL` link passes)                                                                                                                                                 |
| `CHK_applications_logo_key_sha256`       | `logo_key ~ '^[0-9a-f]{64}$'` (a `NULL` key passes)                                                                                                                                                  |
| `FK_applications_user_id`                | `user_id` references `users(id)` `ON DELETE CASCADE`                                                                                                                                                 |

There is no separate index on `user_id`: the unique constraint leads with it.

### `application_status`

A PostgreSQL enum shared by `applications` and `status_history`, mirrored by `ApplicationStatus` (`apps/api/src/applications/enums/application-status.enum.ts`). The values are declared in column order, left to right:

```text
wishlist -> applied -> screening -> interview -> offer -> rejected
```

The order is the column order on the board, not an allowed transition sequence.

### `status_history`

Entity `StatusHistoryEntry` (`apps/api/src/applications/entities/status-history-entry.entity.ts`), migration `apps/api/src/database/migrations/1794092277069-CreateStatusHistory.ts`. Internal only.

| Column           | Type                                     | Notes                                                        |
| ---------------- | ---------------------------------------- | ------------------------------------------------------------ |
| `id`             | `uuid`, primary key                      | Assigned by the app; `gen_random_uuid()` is a fallback       |
| `application_id` | `uuid`, not null                         | Foreign key to `applications.id`, `ON DELETE CASCADE`        |
| `from_status`    | `application_status`, nullable           | `NULL` for the entry written when the application is created |
| `to_status`      | `application_status`, not null           |                                                              |
| `changed_at`     | `timestamptz`, not null, default `now()` | The app sets it to `clock_timestamp()`, see "History"        |

The index `IDX_status_history_application_id_changed_at` on `(application_id, changed_at)` serves the chronological history of one application and the cascade from `applications`. The names of the history foreign key and this index are in `entities/status-history.constraints.ts`.

### `recruiter_contacts`

Entity `RecruiterContact` (`apps/api/src/applications/entities/recruiter-contact.entity.ts`), migration `apps/api/src/database/migrations/1794240739795-CreateRecruiterContacts.ts`. Internal only. The recruiters and other contact persons of one application. Changing a contact does not change the application's `updated_at`.

| Column           | Type                                     | Notes                                                                                        |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `id`             | `uuid`, primary key                      | Assigned by the app; `gen_random_uuid()` is a fallback                                       |
| `application_id` | `uuid`, not null                         | Foreign key to `applications.id`, `ON DELETE CASCADE`                                        |
| `name`           | `varchar(200)`, not null                 | Not blank (`CHECK`)                                                                          |
| `email`          | `varchar(254)`, nullable                 |                                                                                              |
| `phone`          | `varchar(50)`, nullable                  |                                                                                              |
| `profile_url`    | `varchar(2048)`, nullable                | A profile link such as LinkedIn; when set, must start with `http://` or `https://` (`CHECK`) |
| `note`           | `varchar(2000)`, nullable                | Free multi-line text                                                                         |
| `created_at`     | `timestamptz`, not null, default `now()` |                                                                                              |
| `updated_at`     | `timestamptz`, not null, default `now()` | Set by TypeORM on update                                                                     |

Constraints (names in `entities/recruiter-contact.constraints.ts`):

| Name                                               | Rule                                                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `CHK_recruiter_contacts_name_not_blank`            | `btrim(name) <> ''`                                                                                                     |
| `CHK_recruiter_contacts_profile_url_http`          | `profile_url ~* '^https?://'` (a `NULL` link passes)                                                                    |
| `FK_recruiter_contacts_application_id`             | `application_id` references `applications(id)` `ON DELETE CASCADE`                                                      |
| `IDX_recruiter_contacts_application_id_created_at` | Index on `(application_id, created_at)`: the contacts of one application in creation order, their count and the cascade |

An application has at most 20 contacts (`RECRUITER_CONTACT_LIMITS.maxPerApplication`). The service enforces the limit; the database has no constraint for it.

**Cascades:** deleting a user deletes its applications, and deleting an application deletes its status history and its recruiter contacts.

## Validation

`CreateApplicationDto` (`apps/api/src/applications/dto/create-application.dto.ts`) defines the rules; `UpdateApplicationDto` reuses them. The global `ValidationPipe` rejects unknown fields (`forbidNonWhitelisted`), so `userId`, `position` or any other extra property gives `400 validation-error`. Every invalid field is listed in `errors[]`, and rejected values are never echoed.

| Field           | Required | Rules                                                                                                                                                                                                                                                              |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `company`       | yes      | String, trimmed before validation, 1 to 200 characters, no control or bidirectional formatting characters                                                                                                                                                          |
| `role`          | yes      | Same as `company`                                                                                                                                                                                                                                                  |
| `vacancyUrl`    | no       | String or `null`, trimmed, at most 2048 characters, an absolute `http` or `https` URL (the scheme is required), no credentials (`user:pass@host` or `user@host`), no control or bidirectional formatting characters                                                |
| `status`        | no       | One of the `application_status` values; defaults to `wishlist` when omitted. `null` is rejected. Create only                                                                                                                                                       |
| `nextStepAt`    | no       | String or `null`: an RFC 3339 date-time with an explicit offset (`Z` or `+hh:mm`/`-hh:mm`), for example `2026-11-20T14:00:00+01:00`. Seconds and a fraction are optional; impossible dates (month 13, February 30) are rejected. Precision is kept to milliseconds |
| `nextStepLabel` | no       | String or `null`, trimmed, 1 to 200 characters, no control or bidirectional formatting characters                                                                                                                                                                  |
| `notes`         | no       | String or `null`, at most 10000 characters, kept as sent (not trimmed). Tab, line feed and carriage return are allowed; other control characters and bidirectional formatting characters are not. An empty or whitespace-only value is stored as `null`            |
| `logoDraftId`   | no       | String or `null`, a UUID: the logo that the vacancy extraction kept for the draft (`logo.draftId`), valid 24 hours. Create only; a logo that cannot be saved never fails the request, see [Logo](#logo)                                                            |

Notes on the rules:

- **Trimming:** `@Trim()` (`apps/api/src/common/decorators/trim.decorator.ts`) runs before validation, so a whitespace-only `company`, `role` or `nextStepLabel` fails the minimum length, and stored values never carry stray spaces. `@BlankToNull()` (`apps/api/src/common/decorators/blank-to-null.decorator.ts`) turns a blank `notes` into `null`.
- **Control characters:** `SINGLE_LINE_TEXT_PATTERN` (in `common/validation/text-patterns.ts`) rejects every Unicode `Cc` character (PostgreSQL rejects NUL in `varchar`, which would otherwise be a 500); `MULTI_LINE_TEXT_PATTERN` allows tab and line breaks for `notes`.
- **Bidirectional formatting characters:** both patterns also reject `BIDI_CONTROL_CHARACTER_CLASS`: LRM and RLM (U+200E, U+200F), the embeddings and overrides (U+202A to U+202E) and the isolates (U+2066 to U+2069). They are invisible but reorder the text around them, so `Acme` followed by U+202E and `gnp.exe` displays as `Acmeexe.png`. Multi-line text rejects them too, because an unterminated override would reorder whatever is displayed after it. Other format characters stay allowed: the zero-width joiner of emoji sequences and the soft hyphen. Right-to-left text (Arabic, Hebrew) displays correctly without these characters.
- **Vacancy links:** credentials are rejected so a link cannot pose as another site when displayed (`https://linkedin.com@evil.com`). Internal hosts such as `127.0.0.1` or `169.254.169.254` are accepted on purpose, because the API never fetches the link. **Any future server-side fetch of a vacancy link must block private, loopback and link-local addresses.** The database `CHECK` repeats the scheme rule as a second line of defense.
- **`nextStepAt`:** the offset is required, so the stored moment never depends on the server's time zone (`APPLICATION_FORMATS.nextStepAtPattern`). `ApplicationMapper` converts the string to a `Date`, which drops fractional digits after the third. Responses return it as an ISO 8601 UTC string.
- **Limits** match the column sizes: `APPLICATION_LIMITS.companyMaxLength`, `roleMaxLength`, `vacancyUrlMaxLength`, `nextStepLabelMaxLength` and `notesMaxLength` in `applications.constants.ts`.

### Recruiter contact fields

`CreateRecruiterContactDto` (`apps/api/src/applications/dto/create-recruiter-contact.dto.ts`) defines the rules; `UpdateRecruiterContactDto` reuses them as `PartialType(..., { skipNullProperties: false })`. Unknown fields, including `id`, `applicationId` and `userId`, give `400 validation-error`.

| Field        | Required | Rules                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`       | yes      | String, trimmed, 1 to 200 characters, no control or bidirectional formatting characters. `null` is rejected, also on update                                                                                                                                                                                                                                                                                                          |
| `email`      | no       | String or `null`, trimmed, at most 254 characters, a valid email address without whitespace, quotes, angle brackets, backslashes, commas, semicolons, colons, parentheses, square brackets, control or bidirectional formatting characters (`RECRUITER_CONTACT_FORMATS.emailPattern`), so quoted local parts such as `"<img src=x>"@example.com`, display names and IP-literal domains are rejected. Stored as sent (not lowercased) |
| `phone`      | no       | String or `null`, trimmed, at most 50 characters: at least one digit, plus spaces, parentheses, dots, hyphens and an optional leading `+` (`RECRUITER_CONTACT_FORMATS.phonePattern`)                                                                                                                                                                                                                                                 |
| `profileUrl` | no       | String or `null`: a profile link such as LinkedIn, with the same rules as `vacancyUrl` (`@IsWebLink`): trimmed, at most 2048 characters, absolute `http` or `https`, no credentials, any host                                                                                                                                                                                                                                        |
| `note`       | no       | String or `null`, at most 2000 characters, kept as sent. Tab and line breaks are allowed; other control characters and bidirectional formatting characters are not. An empty or whitespace-only value becomes `null`                                                                                                                                                                                                                 |

A whitespace-only `email`, `phone` or `profileUrl` is rejected, not turned into `null`; send `null` to clear the field. The limits are `RECRUITER_CONTACT_LIMITS` in `applications.constants.ts`.

## Endpoints

All routes live under `/api/v1/applications` (`APPLICATIONS_ROUTE`; the contact routes use `RECRUITER_CONTACTS_ROUTE`, `applications/:id/contacts`), except the contacts list at `/api/v1/contacts` (`CONTACTS_ROUTE`). All of them require an access token. The `:id` and `:contactId` parameters must be UUIDs (`ParseUUIDPipe`). The contact errors are described in [Recruiter contacts](#recruiter-contacts). The OpenAPI document (Swagger UI at `/api/docs`, development only) describes the schemas.

| Method and path                                       | Success                               | Errors                       |
| ----------------------------------------------------- | ------------------------------------- | ---------------------------- |
| `POST /api/v1/applications`                           | `201`, `ApplicationResponseDto`       | 400, 401, 404, 429, 503      |
| `GET /api/v1/applications/:id`                        | `200`, `ApplicationDetailResponseDto` | 400, 401, 404, 429, 503      |
| `PATCH /api/v1/applications/:id`                      | `200`, `ApplicationResponseDto`       | 400, 401, 404, 429, 503      |
| `PATCH /api/v1/applications/:id/move`                 | `200`, `ApplicationResponseDto`       | 400, 401, 404, 429, 503      |
| `GET /api/v1/applications/:id/history`                | `200`, `StatusHistoryResponseDto`     | 400, 401, 404, 429, 503      |
| `DELETE /api/v1/applications/:id`                     | `204`, empty body                     | 400, 401, 404, 429, 503      |
| `POST /api/v1/applications/:id/contacts`              | `201`, `RecruiterContactResponseDto`  | 400, 401, 404, 409, 429, 503 |
| `PATCH /api/v1/applications/:id/contacts/:contactId`  | `200`, `RecruiterContactResponseDto`  | 400, 401, 404, 429, 503      |
| `DELETE /api/v1/applications/:id/contacts/:contactId` | `204`, empty body                     | 400, 401, 404, 429, 503      |
| `GET /api/v1/contacts`                                | `200`, `ContactListResponseDto`       | 401, 429, 503                |

`ApplicationResponseDto` (`apps/api/src/applications/dto/application-response.dto.ts`, built by `ApplicationMapper.toResponse`) has `id`, `company`, `role`, `vacancyUrl`, `status`, `position`, `nextStepAt`, `nextStepLabel`, `notes`, `logoUrl`, `createdAt` and `updatedAt`. Unset optional fields are `null`. It never contains the owner id or the logo key. `logoUrl` is the public address of the stored logo (`<S3_PUBLIC_URL>/<logo_key>.webp`, built by `LogoUrlBuilder`), and it is `null` when the application has no logo or logo storage is off. A logo is attached on create (`logoDraftId`) and removed by `PATCH` with `logoUrl: null`, or when the company changes to another company; see [Logo](#logo). `GET /api/v1/applications/:id` returns `ApplicationDetailResponseDto` (`dto/application-detail-response.dto.ts`), the same fields plus `contacts` (see [Read](#read)); create, update and move return the plain `ApplicationResponseDto`.

Error cases:

- **`400 validation-error`**: an invalid body (see [Validation](#validation)) or a `:id` that is not a UUID.
- **`404 application-not-found`**: the user has no application with this id. A missing application and another user's application give the same body, so the response never reveals whether an id exists.
- **`404 resource-not-found`**: on `POST`, `DELETE` and `PATCH .../move`, the account was deleted after the access token was issued (the board lock finds no user row). `GET` (also the history) and a plain `PATCH` return `application-not-found` in that case, because the applications were deleted with the account.
- **`401 unauthenticated`**: missing or invalid access token.
- **`429 rate-limited`**: the default limit of 100 requests per minute per client IP (`DEFAULT_THROTTLE`, see [authentication.md, "Rate limiting"](./authentication.md#rate-limiting)).
- **`503 service-unavailable`**: the database or Redis is unavailable.

### Create

`POST /api/v1/applications`, body `CreateApplicationDto`. `ApplicationsService.create`, in one transaction:

1. Takes the user's board lock (`BoardLockService.lock`); no user row gives `404 resource-not-found`.
2. Computes the position after the last card of the target column (`BoardPositionService.nextPosition`: `COALESCE(MAX(position) + 1, 0)` over the user's cards in that column).
3. Inserts the application with that `position` (`status` defaults to `wishlist`).
4. Inserts the first status history entry, `from_status = NULL`, `to_status = status`.

The history is read through [the history endpoint](#history).

When the body has `logoDraftId`, `ApplicationsService.create` attaches the waiting logo before the transaction, so no board lock is held during the upload; the key is written with the new row. A logo that cannot be attached saves the application without one. See [Logo](#logo).

### Read

`GET /api/v1/applications/:id` returns `ApplicationDetailResponseDto`: the application fields plus `contacts`, its recruiter contacts as `RecruiterContactResponseDto[]`, oldest first (`created_at`, then `id`), and `[]` when there are none. `ApplicationsService.findOne`:

1. Loads the application by `id` and `user_id` together (`findOwned`); none gives `404 application-not-found` and the contacts are not queried.
2. Reads the contacts with `RecruiterContactsService.listForApplication(userId, id)`, a query scoped by `application_id` and, through the `application` relation, by the owner. The list is bounded by the limit of 20 contacts, so it is not paginated.
3. Builds the response with `ApplicationMapper.toDetailResponse`.

Both services live in `ApplicationsModule`, so `ApplicationsService` injects `RecruiterContactsService` directly, with no module cycle.

### Update

`PATCH /api/v1/applications/:id`, body `UpdateApplicationDto` (`apps/api/src/applications/dto/update-application.dto.ts`): any subset of the create fields except `status`.

- An **omitted** field stays unchanged.
- **`null` clears** a nullable field: `vacancyUrl`, `nextStepAt`, `nextStepLabel`, `notes`. A blank `notes` also clears it. An empty string for `vacancyUrl` or `nextStepLabel` is rejected; send `null` instead.
- `company` and `role` **cannot be `null`**.
- `logoUrl` accepts only **`null`**, which removes the logo. A string gives `400 validation-error`, and `logoDraftId` is an unknown field here. See [Logo](#logo).
- `status` and `position` **cannot be changed** here and are rejected as unknown fields; the card moves only through [the move endpoint](#move).
- An **empty body** is allowed: nothing is written and the current application is returned.

`ApplicationsService.update` builds the changes with `ApplicationMapper.toChanges` (only the fields present in the body) and runs one column-level `UPDATE ... WHERE id = ? AND user_id = ?`. No affected row gives `404 application-not-found`. The update never touches `status` or `position`, so it needs no board lock and cannot overwrite a concurrent move. `updated_at` moves forward. When the body has `company`, the stored company is read first and the logo is cleared when the names do not match (see [Logo](#logo)); that read is the only extra query.

### Move

`PATCH /api/v1/applications/:id/move`, body `MoveApplicationDto` (`apps/api/src/applications/dto/move-application.dto.ts`). Both fields are required and unknown fields are rejected (`userId`, `id`, ...):

| Field      | Rules                                                                                                                                                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`   | One of the `application_status` values: the target column, which may be the column the card is already in                                                                                                                                                                                 |
| `position` | Integer from 0 to 2147483647 (`MAX_BOARD_POSITION`, the maximum of the `integer` column): the final zero-based index of the card in the target column. A value past the end of the column is clamped (the card goes last), not an error; a value above the maximum is rejected with `400` |

The request states the target, not a delta, so repeating it gives the same result. The response is the moved `ApplicationResponseDto` with its new `status` and `position`.

`ApplicationsService.move`, in one transaction:

1. Takes the user's board lock (`BoardLockService.lock`) as its first statement; no user row gives `404 resource-not-found`.
2. Loads the application by `id` and `user_id`; none gives `404 application-not-found`. This comes after the lock, so a concurrent delete or move of the same card is serialized and the card is read in its current state.
3. Calls `BoardPositionService.moveCard` (see [Position invariant](#position-invariant)), which renumbers the columns it touches.
4. If `status` differs from the stored one, inserts one status history entry (`from_status` = old, `to_status` = new). A move inside a column and a move to the position the card already has write no history entry; the latter writes nothing at all.
5. Reloads the application and returns it.

**Lock order:** the board lock is taken before the application is read, and every statement of `moveCard` runs after it, so a move cannot deadlock with a create, delete or other move of the same user.

### History

`GET /api/v1/applications/:id/history` returns the status changes of one application, oldest first:

```json
{
  "items": [
    {
      "id": "…",
      "fromStatus": null,
      "toStatus": "wishlist",
      "changedAt": "2026-11-07T10:15:30.000Z"
    },
    {
      "id": "…",
      "fromStatus": "wishlist",
      "toStatus": "applied",
      "changedAt": "2026-11-08T09:00:00.000Z"
    }
  ]
}
```

- **Shape:** `StatusHistoryResponseDto` (`dto/status-history-response.dto.ts`) with `items: StatusHistoryEntryResponseDto[]` (`dto/status-history-entry-response.dto.ts`: `id`, `fromStatus`, `toStatus`, `changedAt`). `StatusHistoryMapper` copies only these fields, so the application id never leaves the server. The `{ items }` wrapper (not a bare array) is deliberate: pagination members can be added later without breaking clients.
- **`fromStatus` is `null`** only for the first entry, written when the application was created. Every later entry is a column change; a move inside a column and a no-op move write none.
- **Order:** `ApplicationsService.getHistory` sorts by `changed_at ASC`, served by the `(application_id, changed_at)` index. `ApplicationsService.recordStatusChange` sets `changed_at` explicitly to `clock_timestamp()` (the column default `now()` is only a fallback). `clock_timestamp()` is read when the insert runs, after the board lock was granted, so the timestamp follows the order in which the moves were applied. `now()` would be the start of the transaction, taken before the request waited for the lock, so two concurrent moves of one card could get their timestamps in the opposite order and break the chain of `fromStatus` and `toStatus`. Every write adds at most one entry per transaction and the lock serializes the writers, so entries of one application do not share a timestamp and no tiebreaker is needed (a random `id` would not order anything anyway).
- **Ownership:** the service loads the application by `id` and `user_id` first (`findOwned`); a missing or foreign application gives `404 application-not-found` with an identical body, and the history query does not run. The history query is scoped to the owner as well (`where: { applicationId, application: { userId } }`), so it cannot return another user's rows even if the first check changes. `StatusHistoryEntry.application` is a read-only `ManyToOne` handle on the same `application_id` column with `createForeignKeyConstraints: false`: it adds no constraint or column, the foreign key stays the one declared on `applicationId`, and no migration is needed.
- **Accepted risk, no pagination:** the response is not paginated. An application's history grows only with user-driven column changes, and the default throttle (100 requests per minute per IP) bounds how fast one client can add entries. There is no cap on the history size; the MVP plan's out-of-scope list has only a per-user cap on the number of applications. Add pagination (cursor on `changed_at`, `id`) inside the `{ items }` wrapper if histories grow.

### Delete

`DELETE /api/v1/applications/:id`. `ApplicationsService.remove`, in one transaction:

1. Takes the user's board lock; no user row gives `404 resource-not-found`.
2. Loads the application by `id` and `user_id`; none gives `404 application-not-found` (also when it was already deleted).
3. Deletes it; its status history goes with it (`ON DELETE CASCADE`).
4. Closes the gap in its column (`BoardPositionService.closeGap`).

### Logo

The logo of an application is a WebP file in object storage, named by the SHA-256 of its bytes (`applications.logo_key`, see [Data model](#data-model)). The key never leaves the API: `logoUrl` is its public address, `<S3_PUBLIC_URL>/<key>.webp`, or `null`. The logo waits in Redis after the vacancy extraction (`LogoDraftStore`, `logo-draft:v1:{userId}:{draftId}`, 24 hours); the extraction is described in [vacancy-extraction.md](./vacancy-extraction.md).

**Attach on create.** `POST /api/v1/applications` with `logoDraftId`. `LogoAttacher.attach(userId, draftId)` runs before the transaction:

1. `LogoDraftStore.find` reads the draft under the caller's id. The user id is part of the key, so another user's draft is not found, and neither is an unknown or an expired one.
2. `LogoStorage.save` uploads the file under its key. The key is the SHA-256 of the bytes, so the same image always gives the same key, and a repeated upload is harmless.
3. The draft is not deleted, so a save that is retried attaches the same logo again.

**3 second limit.** The Redis read and the upload share one limit of 3 seconds (`LOGO_ATTACH.timeoutMilliseconds`), enforced with `DeadlineRunner`: the upload is aborted when the limit passes, and nothing waits for a call that ignores its signal. `attach` never rejects.

**A logo never fails the save.** `attach` returns `null` and the application is saved without a logo when the draft is not found, the Redis read or the upload fails, or the limit passes. Each such case logs one warning, `logo not attached`, with `userId` and `reason`: `draft-not-found`, `timeout`, `attach-failed`, or the storage reason (`not-configured`, `http-status`, `network`, `unexpected`), with `status` or `code` when the storage gives one. The warning never holds image bytes, addresses or credentials. With logo storage off (no `S3_*` credentials), nothing is read or uploaded and nothing is logged.

**Remove on update.** `PATCH` with `logoUrl: null` clears `logo_key`. A string is refused, because a logo is attached only on create.

**Clear on a company change.** When the body has `company`, `ApplicationsService.update` reads the stored application, scoped by owner: a missing or another user's application gives `404 application-not-found` and changes nothing. The logo is cleared, in the same `UPDATE`, when the new name does not match the stored one. A body without `company` makes no extra read. `CompanyNameMatcher` lower-cases both names, removes diacritics and punctuation, drops legal forms (such as `Oy`, `Ab`, `Ltd`, `GmbH`, `Inc`) and compares the rest: two names match when they are equal or one is the leading words of the other. `Acme Oy` to `Acme` keeps the logo; `Acme Corp` to `Globex` clears it; `Acme Bank` to `Acme Foods` clears it.

**Known limits.**

- The comparison is with the company stored at that moment, not with the first one (a decision of the user). `Acme Bank` to `Acme` keeps the logo, and so does `Acme` to `Acme Foods`, although the logo then belongs to another company. The user removes it with `logoUrl: null`.
- The stored company is read first and written by a separate statement. A company change that races another change is compared with the name that was read, which may no longer be the one it replaces.
- No cleanup. A file stays in storage after its logo is removed, after its application is deleted and after a save that failed. Files are at most 32 KB.
- With logo storage off, `logoUrl` is `null` even when a key is stored, so no link points at an unreachable bucket.

### Recruiter contacts

The contacts of one application, at most 20 (`RECRUITER_CONTACT_LIMITS.maxPerApplication`). `RecruiterContactResponseDto` (`dto/recruiter-contact-response.dto.ts`, built by `RecruiterContactMapper.toResponse`) has `id`, `name`, `email`, `phone`, `profileUrl`, `note`, `createdAt` and `updatedAt`; it never contains the application id or the owner id. Contact writes do not take the board lock and do not change the application's `updated_at`. The contacts of one application are read through `GET /api/v1/applications/:id` (see [Read](#read)), those of all applications through `GET /api/v1/contacts` (see [Contacts list](#contacts-list)); board cards carry only their number, `contactCount` (see [board.md](./board.md)).

**Ownership** goes through the parent application. Every request to these routes first checks that the caller owns `:id`; a missing or foreign application gives `404 application-not-found`, so nothing about its contacts is revealed. The contact is then addressed by `id` **and** `application_id`, so a contact of another application (of the same or another user) gives `404 resource-not-found` with detail `No contact with the given id exists.` and is never changed.

- **Create** (`POST /api/v1/applications/:id/contacts`, body `CreateRecruiterContactDto`). `RecruiterContactsService.create`, in one transaction:
  1. Loads the application by `id` and `user_id` with `SELECT ... FOR NO KEY UPDATE`; none gives `404 application-not-found`. The row lock serializes concurrent creates for one application, so the count below cannot be raced past the limit. `FOR NO KEY UPDATE` does not conflict with the `FOR KEY SHARE` lock that the foreign key check of the insert takes, nor with plain reads.
  2. Counts the application's contacts; at 20 it throws `409 conflict` (detail `An application can have at most 20 contacts.`).
  3. Inserts the contact with an app-generated UUID (unset fields `null`) and reads it back.
- **Update** (`PATCH .../contacts/:contactId`, body `UpdateRecruiterContactDto`). Checks ownership (`existsBy({ id, userId })`), builds the changes with `RecruiterContactMapper.toChanges` (only fields present in the body; `null` clears a nullable field) and runs one `UPDATE ... WHERE id = :contactId AND application_id = :id`. No affected row gives `404 resource-not-found`. An empty body writes nothing and returns the contact (still `404` when it is missing).
- **Delete** (`DELETE .../contacts/:contactId`). Checks ownership, then `DELETE ... WHERE id = :contactId AND application_id = :id`; no affected row gives `404 resource-not-found`. Deleting an application deletes its contacts (`ON DELETE CASCADE`).

### Contacts list

`GET /api/v1/contacts` returns every contact of the user across all applications, oldest first. It takes no parameters; the user comes from the token.

```json
{
  "items": [
    {
      "id": "…",
      "name": "Anna Recruiter",
      "email": "anna@example.com",
      "phone": null,
      "profileUrl": null,
      "note": null,
      "createdAt": "2026-11-07T10:15:30.000Z",
      "updatedAt": "2026-11-07T10:15:30.000Z",
      "application": {
        "id": "…",
        "company": "Acme Corp",
        "role": "Backend Developer",
        "status": "interview"
      }
    }
  ]
}
```

- **Shape:** `ContactListResponseDto` (`dto/contact-list-response.dto.ts`) with `items: ContactListItemDto[]` (`dto/contact-list-item.dto.ts`): the fields of `RecruiterContactResponseDto`, `note` included, plus `application`, a `ContactApplicationDto` (`dto/contact-application.dto.ts`: `id`, `company`, `role`, `status`). `RecruiterContactMapper.toListResponse` copies only these fields. A user without contacts gets `{ "items": [] }`. As in the history, the wrapper leaves room for pagination members.
- **What is listed:** contacts of `rejected` applications are included. A contact belongs to one application, so a person added to two applications appears twice, once per application.
- **Query:** `RecruiterContactsService.listForUser` runs one `find` on `recruiter_contacts`, joined to `applications` through the `RecruiterContact.application` relation, so the number of queries does not grow with the number of applications or contacts. The columns are selected explicitly: the application notes, the vacancy link and the owner id are never read. The order is `created_at`, then `id`. The endpoint added no migration or index: `UQ_applications_user_status_position` leads with `user_id` (the filter) and `IDX_recruiter_contacts_application_id_created_at` with `application_id` (the join).
- **Ownership:** the query itself is scoped by the owner (`where: { application: { userId } }`). There is no id in the request, so there is no `404` and no separate ownership check.
- **Accepted risk, no pagination:** the whole list is returned, because the contacts page needs all of it for its counts and client-side search. An application has at most 20 contacts, but the number of applications per user has no cap, so the response size has none either. A cap on applications is in the MVP plan's out-of-scope list.

## Position invariant

For every user and column, the `position` values are dense: `0, 1, ..., n-1`, with no gaps and no duplicates.

- **Create** appends the card at position `n` of its column (`0` in an empty column). Cards of other users and other columns are not counted.
- **Delete** moves every card of the same user and column below the removed position up by one, in one multi-row `UPDATE`. The unique constraint is deferrable (`INITIALLY IMMEDIATE`), so PostgreSQL checks it at the end of the statement, not per row, and the shift does not collide with itself.
- **Move** (`BoardPositionService.moveCard`) takes the final zero-based index of the card in the target column. Only the upper bound is clamped: a position past the end places the card last. Negative, non-integer and above-`MAX_BOARD_POSITION` positions are rejected earlier, by the request DTO. The column size is `nextPosition` (positions are dense, so `MAX + 1` is the size). The clamp is `min(position, size - 1)` inside the same column and `min(position, size)` in another one. All statements run through the caller's transaction `manager`, are scoped by `user_id` and bind every value as a parameter.
  - **Same position:** same column and the clamped position equals the current one. Nothing is written.
  - **Inside a column:** one `UPDATE` over the positions between the old and the new one. The moved card takes the new position, every other card in that range shifts by `-1` (card moved down) or `+1` (card moved up). One statement is enough because the unique constraint is checked at its end.
  - **To another column:** three statements, in this order: (1) shift the target cards at or below the position down by one (skipped when appending); (2) set `status` and `position` of the card; (3) `closeGap` in the source column. Step 3 comes after step 2, so the card is no longer counted in the source column.
  - Alternatives that were rejected: `SET CONSTRAINTS ... DEFERRED` (hides violations until commit), parking the card at `-1` (violates the non-negative `CHECK`) and fractional ranks (need rebalancing).
  - `moveCard` does not take the board lock and does not write `status_history`; its caller does both, in the same transaction.
- **`updated_at` rule:** shifted cards keep their `updated_at` (`openGap`, `closeGap` and the shift inside a column set it to its own value), because a card that moved after another card's change was not edited. The moved card gets `updated_at = now()`. A move to the same position changes nothing.
- The unique constraint is the database's last line of defense; the lock below is what prevents two writers from choosing the same position.

## Concurrency: the per-user board lock

`BoardLockService.lock(manager, userId)` (in `BoardModule`) takes the lock through `UsersService.lockForBoardChange(manager, userId)`, which owns the query on the `users` table. The query runs `SELECT ... FROM users WHERE id = ? FOR NO KEY UPDATE` inside the caller's transaction and returns `false` when the user no longer exists; `lock` turns `false` into `ResourceNotFoundException`. The lock is held until the transaction commits or rolls back.

- **Why lock the user row:** locking the affected application rows is not enough. An empty column has no rows to lock, so two concurrent creates in it would both read `MAX(position)` as nothing and both pick position `0`. The user row always exists while the user does, so it serializes every board write of that user.
- **Why `FOR NO KEY UPDATE` and not `FOR UPDATE`:** foreign key checks take `FOR KEY SHARE` on the referenced user row. `FOR NO KEY UPDATE` does not conflict with it, so inserting a session (a login of the same user) is not blocked by a board write. `FOR UPDATE` would block it.
- **Lock-ordering rule:** every board write takes this lock first, before it reads or changes any application row. With one lock always taken first, two board writes of the same user cannot deadlock each other. Create, delete and move all call `BoardLockService.lock` as the first statement of their transaction.
- Board writes of different users never wait for each other.

## Logging

`ApplicationsService` logs `application created`, `application updated` (with the changed field names), `application moved` (`applicationId`, `userId`, `fromStatus`, `toStatus`, `position`) and `application deleted` with ids and statuses only, never company names, links or notes.

`LogoAttacher` logs one warning, `logo not attached`, for each attach that failed (see [Logo](#logo)), with `userId` and `reason`, and `status` or `code` for storage failures. It never logs image bytes, addresses or credentials.

`RecruiterContactsService` logs `recruiter contact created`, `recruiter contact updated` (with the changed field names in `fields`) and `recruiter contact deleted`, each with `contactId`, `applicationId` and `userId` only. Names, emails, phone numbers, profile links and notes are never logged. Rejected requests (limit reached, not found) are not logged.

## Tests

- `apps/api/test/applications.e2e-spec.ts`: the endpoints end to end, including ownership (`404` for another user's application, identical to a missing one), position handling on create and delete, `updated_at` on shifted cards, the `contacts` of `GET /applications/:id` (empty for a new application, creation order, no contacts of other applications or users), and two concurrency tests (five concurrent creates in one column get positions 0 to 4; a concurrent create and delete keep the column dense). The concurrency tests use `ArrivalBarrier` (`apps/api/test/utils/arrival-barrier.ts`) to make every request reach the lock before any continues.
- `apps/api/test/application-move.e2e-spec.ts`: `PATCH /applications/:id/move` end to end, the HTTP contract: the response shape, one happy-path move inside a column and one to another column (response and resulting board state), status history (one entry per column change, none for a reorder or a no-op), `updated_at` of a no-op, a repeated request, ownership (`404` identical to a missing id, the foreign card, column and history unchanged) and the `400`/`401` cases. The positioning matrix (clamping, empty columns, dense positions, other users' cards) is not repeated here; it is owned by `board-position.e2e-spec.ts`.
- `apps/api/test/application-history.e2e-spec.ts`: `GET /applications/:id/history` end to end: the strict response shape, the single `fromStatus: null` entry of a new application, chronological entries after cross-column moves, no entry for a same-column move, no entries of other applications or users, ownership (`404` identical to a missing id) and the `400`/`401` cases.
- `apps/api/test/application-logo.e2e-spec.ts`: the logos end to end, against PostgreSQL, Redis and the local SeaweedFS: `POST` with a draft saves the logo, detail and board return the same `logoUrl`, the file downloads without credentials as `image/webp`, two applications with one image share one key, another user's, an unknown or an unreachable-storage draft saves without a logo, a malformed `logoDraftId` gives `400`. `PATCH`: `logoUrl: null` removes the logo, a string gives `400`, a different company clears it, `Acme Oy` to `Acme` keeps it, and another user's application gives `404` and keeps its logo. It also checks `GET /health` with unreachable storage. The suite deletes the object it uploads. The attach outcomes, with fake timers for the hanging Redis and storage, are unit-tested in `apps/api/src/company-logos/logo-attacher.spec.ts`.
- `apps/api/test/database/board-lock.e2e-spec.ts`: the lock blocks a second board change of the same user, does not block a session insert, and returns `false` for a missing user.
- `apps/api/test/database/board-position.e2e-spec.ts`: `BoardPositionService.moveCard` against a real PostgreSQL (columns seeded with `ApplicationSeeder` from `apps/api/test/utils/seed-applications.ts`). It owns the positioning matrix: moves inside a column and to another one, clamping, empty columns, dense positions, `updated_at` of shifted and moved cards, the no-op, and another user's columns.
- `apps/api/test/database/move-transaction.e2e-spec.ts`: the move as one transaction (rollback when a step fails) and concurrent moves. One test makes the request that started first take the board lock last and checks that the history of the card is a consistent chain, which fails if `changed_at` is the transaction start (`now()`).
- `apps/api/test/recruiter-contacts.e2e-spec.ts`: the contact endpoints end to end: the exact response keys, partial update, `null` clearing a field, the empty `PATCH`, `400` for a `null` name, for `id`/`applicationId` in the body, a malformed id and a `javascript:` profile link, `401`, delete then `404`, the 21st contact (`409`), the application's `updated_at` left unchanged, and both ownership cases (another user's application gives `application-not-found`, a contact of another application gives `resource-not-found`), each checking that the foreign contact is unchanged.
- `apps/api/test/contacts.e2e-spec.ts`: `GET /contacts` end to end: `401` without a token, the empty list, the exact item and application keys (no application notes or owner id), the order across applications and the `id` tiebreaker, a person linked to two applications, a contact of a rejected application, isolation between two users, and fresh data after a stage move, a company edit and an application delete. It also counts the SQL statements with `SqlQueryCounter` (`apps/api/test/utils/sql-query-counter.ts`): the same number of queries for 2 and for 20 applications.
- `apps/api/test/database/schema.e2e-spec.ts`: the constraints, defaults and cascades of the tables.
- Unit tests next to the code: `applications.service.spec.ts`, `create-application.dto.spec.ts`, `update-application.dto.spec.ts`, `move-application.dto.spec.ts` and `application.mapper.spec.ts`, `status-history.mapper.spec.ts`, `recruiter-contacts.service.spec.ts`, `create-recruiter-contact.dto.spec.ts`, `update-recruiter-contact.dto.spec.ts` and `recruiter-contact.mapper.spec.ts` under `apps/api/src/applications/`; `BoardLockService` unit tests in `apps/api/src/board/board-lock.service.spec.ts` (delegation to `UsersService` and the missing-user error); `UsersService` unit tests in `apps/api/src/users/users.service.spec.ts`.

## Related docs

- [board.md](./board.md): `GET /api/v1/board`, the whole board grouped by column, read after the creates, moves and deletes described here.
- [vacancy-extraction.md](./vacancy-extraction.md): reading a vacancy link into a draft for the create form.
- [errors.md](./errors.md): problem document format; ["Application errors"](./errors.md#application-errors) lists the responses of these endpoints.
- [authentication.md](./authentication.md): access tokens, `@CurrentUser()` and rate limiting.
- [testing.md](./testing.md): how to run the e2e tests and the helpers they use.
- [mvp-plan.md](./mvp-plan.md): phase 7 adds the board, the move endpoint and the history endpoint (all three are done).
