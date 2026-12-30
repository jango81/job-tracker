# Board

Last updated: 2026-12-30

How the Job Tracker API returns the kanban board: one endpoint that lists all cards of the user grouped by column. Moving cards and the status history are described in [applications.md](./applications.md); the error responses are in [errors.md](./errors.md).

Entry points:

- `apps/api/src/board/board.module.ts` (`BoardModule`): imports `UsersModule`; registers the controller, `BoardService`, `BoardMapper`, `BoardLockService` and `BoardPositionService`; exports `BoardLockService` and `BoardPositionService`
- `apps/api/src/board/board.controller.ts` (`BoardController`): `GET /api/v1/board`
- `apps/api/src/board/board.service.ts` (`BoardService.getBoard`): the board query, the grouped contact count query and the grouping into columns
- `apps/api/src/board/mappers/board.mapper.ts` (`BoardMapper`): copies the public card fields and the contact count into the DTOs
- `apps/api/src/board/interfaces/contact-count-row.interface.ts` (`ContactCountRow`): one row of the contact count query
- `apps/api/src/board/board-position.service.ts` (`BoardPositionService`): positions inside a column
- `apps/api/src/board/board-lock.service.ts` (`BoardLockService.lock`): the per-user board lock that every board write takes first
- `apps/api/src/board/board.constants.ts`: the route

## Endpoint

`GET /api/v1/board` (`BOARD_ROUTE`) requires an access token and takes no parameters. The user comes from the token (`@CurrentUser()`), never from the request.

| Method and path     | Success                   | Errors        |
| ------------------- | ------------------------- | ------------- |
| `GET /api/v1/board` | `200`, `BoardResponseDto` | 401, 429, 503 |

```json
{
  "columns": [
    {
      "status": "wishlist",
      "cards": [
        {
          "id": "5d1f3c2a-8b4e-4a6f-9c7d-2e3f4a5b6c7d",
          "company": "Acme Corp",
          "role": "Backend Developer",
          "logoUrl": null,
          "nextStepAt": "2026-11-20T13:00:00.000Z",
          "nextStepLabel": "Technical interview",
          "contactCount": 2
        }
      ]
    },
    { "status": "applied", "cards": [] },
    { "status": "screening", "cards": [] },
    { "status": "interview", "cards": [] },
    { "status": "offer", "cards": [] },
    { "status": "rejected", "cards": [] }
  ]
}
```

- **Shape:** `BoardResponseDto` (`dto/board-response.dto.ts`) with `columns: BoardColumnDto[]` (`dto/board-column.dto.ts`: `status`, `cards`), each card a `BoardCardDto` (`dto/board-card.dto.ts`: `id`, `company`, `role`, `logoUrl`, `nextStepAt`, `nextStepLabel`, `contactCount`). `logoUrl` is the public address of the application's logo, or `null` when it has no logo or logo storage is off; a card shows the same address as `logoUrl` of its application (see [applications.md, Logo](./applications.md#logo)). `nextStepAt` is an ISO 8601 UTC string or `null`; `nextStepLabel` is a string or `null`; `contactCount` is the number of recruiter contacts of the application, an integer, `0` when it has none.
- **A card is a summary.** It has no `notes`, `vacancyUrl`, owner id, logo key or `position`. The position of a card is its index in `cards`. The full application is `GET /api/v1/applications/:id`. `BoardMapper` copies only the listed fields, so a new column never leaks by accident. The card carries only the number of contacts; the contacts themselves are in `GET /api/v1/applications/:id`.
- **Always six columns.** There is exactly one column per `ApplicationStatus` value, in column order (`wishlist`, `applied`, `screening`, `interview`, `offer`, `rejected`), and a column without cards has `cards: []`. `BoardService` builds the columns by iterating the enum, so the order never depends on the database enum order or collation.
- **Errors:** `401 unauthenticated`, `429 rate-limited` and `503 service-unavailable`, as for every protected route (see [errors.md](./errors.md#authentication-errors)). The board of a user without applications, or of a deleted account whose token is still valid, is six empty columns, not an error.

## Query and ordering

`BoardService.getBoard` runs two queries, whatever the number of cards and contacts:

1. One `find` on the `applications` table: `WHERE user_id = ?`, only the card columns plus `logoKey`, `status` and `position` selected (so the large `notes` text is never read), ordered by `status`, then `position`.
2. One grouped count of the contacts (`BoardService.countContacts`): `SELECT contact.application_id, COUNT(*)::int FROM recruiter_contacts contact JOIN applications application ON application.id = contact.application_id WHERE application.user_id = ? GROUP BY contact.application_id`, built with the query builder through the read-only `RecruiterContact.application` relation. The join scopes the count by the owner, so another user's contacts are never counted. The rows (`ContactCountRow`) become a `Map` of application id to count; a card without a row gets `0`. `::int` makes PostgreSQL return a number instead of the `bigint` string of `COUNT(*)`. The `(application_id, created_at)` index of `recruiter_contacts` serves the join.

The query count does not grow with the number of cards or contacts (no query per card or per column). Two tests guard this: the unit tests in `board.service.spec.ts` check that the repository and the count query each run once, and the e2e test in `test/board.e2e-spec.ts` counts the SQL statements `GET /board` sends to the real database (with `SqlQueryCounter` from `test/utils/sql-query-counter.ts`) for a board of 2 cards and a board of 20 cards, both with contacts, and expects equal counts, so an N+1 through relations would fail it. The unique constraint `UQ_applications_user_status_position` leads with `user_id`, and its btree index serves this query.

**Ordering guarantee:** cards in a column are sorted by `position` ascending. Positions are dense (0..n-1) per user and column (see [applications.md, "Position invariant"](./applications.md#position-invariant)), so after a create, move or delete the next `GET /board` shows exactly the new order.

## Module split

- `BoardModule` owns reading the board (`BoardService`), the per-user board lock (`BoardLockService`) and every mutation of `position` (`BoardPositionService`: `nextPosition`, `moveCard`, `closeGap`). No other code writes `position`.
- `BoardLockService.lock(manager, userId)` calls `UsersService.lockForBoardChange`, the `FOR NO KEY UPDATE` query on the `users` row, which stays in `UsersModule` because that module owns the `users` table. It throws `ResourceNotFoundException` when the user no longer exists. See [applications.md, "Concurrency"](./applications.md#concurrency-the-per-user-board-lock).
- `ApplicationsModule` imports `BoardModule` and, inside its own transactions (create, move, delete), first calls `BoardLockService.lock` and then `BoardPositionService`. `BoardModule` imports `UsersModule` but not `ApplicationsModule`, and `UsersModule` does not import `BoardModule`, so there is no import cycle; `BoardModule` reads the `Application` and `RecruiterContact` entities through `TypeOrmModule.forFeature([Application, RecruiterContact])`, the latter only for the contact count.
- Moving a card and reading its history stay on `/api/v1/applications/:id/move` and `/api/v1/applications/:id/history`.

## Accepted risk: the board is not paginated

The board returns every application of the user in a single response. `GET /api/v1/contacts` does the same for contacts and accepts the same risk (see [applications.md, "Contacts list"](./applications.md#contacts-list)). The kanban view needs all cards of all columns at once, and a job search has tens to low hundreds of cards, so pagination would only complicate the client. The response stays small because a card is a summary. There is no per-user cap on the number of applications yet; a cap is in the MVP plan's out-of-scope list. If boards grow, cap the applications per user or load closed columns lazily.

## Tests

- `apps/api/test/board.e2e-spec.ts`: `GET /board` end to end: `401` without a token, six empty columns in order, created cards in the right column, card order (`position`) after creates, a move inside a column and a move to another column, the exact card keys (no `notes`, `vacancyUrl`, `position` or `userId`), isolation between two users, `contactCount` after creating and deleting contacts and without another user's contacts, and the query count for 2 versus 20 cards with contacts.
- Unit tests next to the code: `board.service.spec.ts` (six columns in enum order including empty ones, query order kept, one repository call regardless of the number of cards, the query scoped by user id and without `notes`, `contactCount` per card and `0` without contacts, the count query scoped by user id and run once) and `mappers/board.mapper.spec.ts` (only the public fields, the contact count per card and its `0` default).

## Related docs

- [applications.md](./applications.md): the data model, move and history endpoints and the position invariant.
- [errors.md](./errors.md): problem document format.
- [authentication.md](./authentication.md): access tokens, `@CurrentUser()` and rate limiting.
- [testing.md](./testing.md): how to run the tests.
