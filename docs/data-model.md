# Data model

Last updated: 2026-12-31

The PostgreSQL schema of Job Tracker: five tables and one enum, managed only by TypeORM migrations (`synchronize` and `migrationsRun` are off). This page shows the relations; the column-by-column reference, constraints and validation rules are in [apps/api/docs/applications.md, "Data model"](../apps/api/docs/applications.md#data-model) and [apps/api/docs/authentication.md, "Sessions"](../apps/api/docs/authentication.md#sessions).

Entry points:

- `apps/api/src/users/entities/user.entity.ts` (`User`)
- `apps/api/src/auth/entities/session.entity.ts` (`Session`)
- `apps/api/src/applications/entities/application.entity.ts` (`Application`)
- `apps/api/src/applications/entities/status-history-entry.entity.ts` (`StatusHistoryEntry`)
- `apps/api/src/applications/entities/recruiter-contact.entity.ts` (`RecruiterContact`)
- `apps/api/src/database/migrations/` (one migration per table, plus later changes)

## ER diagram

```mermaid
erDiagram
    users ||--o{ sessions : "has (ON DELETE CASCADE)"
    users ||--o{ applications : "owns (ON DELETE CASCADE)"
    applications ||--o{ status_history : "records (ON DELETE CASCADE)"
    applications ||--o{ recruiter_contacts : "has (ON DELETE CASCADE)"

    users {
        uuid id PK
        varchar email UK "stored lowercase"
        varchar password_hash "argon2id"
        timestamptz created_at
        timestamptz updated_at
    }
    sessions {
        uuid id PK
        uuid user_id FK
        char refresh_token_hash UK "SHA-256, 64 chars"
        char previous_refresh_token_hash "nullable, SHA-256, 64 chars"
        timestamptz expires_at
        timestamptz created_at
        timestamptz last_used_at
        varchar user_agent "nullable"
        inet ip "nullable"
    }
    applications {
        uuid id PK
        uuid user_id FK
        varchar company
        varchar role
        varchar vacancy_url "nullable, http(s) only"
        application_status status
        integer position "zero-based, per column"
        varchar notes "nullable"
        timestamptz next_step_at "nullable"
        varchar next_step_label "nullable"
        char logo_key "nullable, SHA-256, 64 chars"
        timestamptz created_at
        timestamptz updated_at
    }
    status_history {
        uuid id PK
        uuid application_id FK
        application_status from_status "NULL on creation"
        application_status to_status
        timestamptz changed_at
    }
    recruiter_contacts {
        uuid id PK
        uuid application_id FK
        varchar name
        varchar email "nullable"
        varchar phone "nullable"
        varchar profile_url "nullable, http(s) only"
        varchar note "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
```

`application_status` is a PostgreSQL enum used by `applications.status` and both status columns of `status_history`. Its values are the board columns in order: `wishlist`, `applied`, `screening`, `interview`, `offer`, `rejected`.

## Tables

| Table                | Purpose                                                           | Entity               | Migration                                                                                                                             |
| -------------------- | ----------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `users`              | Accounts (unique lowercase email, argon2id password hash)         | `User`               | `1794076597915-CreateUsers.ts`                                                                                                        |
| `sessions`           | One refresh-token session per login                               | `Session`            | `1794077002251-CreateSessions.ts`, then `1798412472160-AddSessionPreviousRefreshTokenHash.ts`                                         |
| `applications`       | Job applications; each one is a card with a column and a position | `Application`        | `1794091937981-CreateApplications.ts`, then `1794160257480-RenameBoardOrderToPosition.ts`, then `1798665090883-AddApplicationLogo.ts` |
| `status_history`     | One row per status change of an application                       | `StatusHistoryEntry` | `1794092277069-CreateStatusHistory.ts`                                                                                                |
| `recruiter_contacts` | Recruiters and other contacts of an application                   | `RecruiterContact`   | `1794240739795-CreateRecruiterContacts.ts`                                                                                            |

All migrations are in `apps/api/src/database/migrations/`.

`applications.logo_key` (`Application.logoKey`) is the SHA-256 of the company logo, which is its object key in storage. The API returns it as `logoKey` on applications and board cards, attaches it on create only when the user's own autofill claimed it, and an update can only clear it (see [applications.md](../apps/api/docs/applications.md)). `AddApplicationLogo` also accepts a database with a leftover `logo_key` column from a reverted implementation: it keeps the values, replaces the old check and removes the orphan `AddApplicationLogoKey1798585272160` row from `migrations`. Its `down()` refuses to run while any `logo_key` is set.

## Indexes and constraints that matter

- `UQ_applications_user_status_position`: `UNIQUE (user_id, status, position) DEFERRABLE INITIALLY IMMEDIATE`. It keeps positions unique per user and column, and its index serves the board query. See [the position algorithm](./position-algorithm.md).
- `IDX_status_history_application_id_changed_at` on `(application_id, changed_at)`: the chronological history of one application.
- `IDX_recruiter_contacts_application_id_created_at` on `(application_id, created_at)`: contacts of one application and their count on the board.
- `UQ_sessions_refresh_token_hash` (unique) and `IDX_sessions_user_id`: look up a session by the hashed refresh token, and by its user.
- `IDX_sessions_previous_refresh_token_hash` (plain, not unique) on `previous_refresh_token_hash`: the hash of the token a session was last rotated from. Logout uses this index, with `refresh_token_hash`, to find the session of a token rotated once.
- `CHECK` constraints reject blank `company`, `role` and contact `name`, negative `position`, and links that do not start with `http://` or `https://`.
- `CHK_applications_logo_key_sha256` allows only 64 lowercase hex characters or NULL in `logo_key`.
- Deleting a user deletes its sessions and applications; deleting an application deletes its history and contacts.

## Ownership and the status change transaction

Every `applications` query is scoped by `user_id`, so another user's application is indistinguishable from a missing one. Contacts and history have no owner column; they are scoped by the owner of their parent application. History is read one application at a time. Contacts are also read across all applications of the user (`GET /api/v1/contacts`), in one query that joins `applications` and filters by its `user_id`.

Moving a card runs in a single transaction (`ApplicationsService.move`): lock the user's row, load the application, renumber the affected columns, and insert a `status_history` row only if the status changed. If any step fails, nothing is written. The steps are in [apps/api/docs/applications.md, "Move"](../apps/api/docs/applications.md#move).

## Related docs

- [Position algorithm](./position-algorithm.md)
- [Authentication flow](./authentication-flow.md)
- [apps/api/docs/applications.md](../apps/api/docs/applications.md)
