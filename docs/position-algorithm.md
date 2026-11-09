# Position algorithm

Last updated: 2026-11-09

How the order of cards inside a board column is stored and kept consistent when cards are created, moved and deleted. The endpoint contract is in [apps/api/docs/applications.md](../apps/api/docs/applications.md#move) and the invariant in [its "Position invariant"](../apps/api/docs/applications.md#position-invariant); this page explains the idea and the steps.

Entry points:

- `apps/api/src/board/board-position.service.ts` (`BoardPositionService`: `nextPosition`, `moveCard`, `closeGap`). No other code writes `position`.
- `apps/api/src/board/board-lock.service.ts` (`BoardLockService.lock`): the per-user lock taken first
- `apps/api/src/applications/applications.service.ts` (`ApplicationsService`: create, move and delete transactions)

## The invariant

For each user and column (`status`), `position` values are dense and zero-based: `0, 1, ..., n-1`, with no gaps and no duplicates. A card's position is therefore its index in the column, and the board query only sorts by `position`. The database enforces uniqueness with `UQ_applications_user_status_position`, a `UNIQUE (user_id, status, position)` constraint declared `DEFERRABLE INITIALLY IMMEDIATE`: it is checked at the end of each statement, not per row, so one multi-row `UPDATE` can shift a range of cards without colliding with itself.

## Operations

`moveCard` receives the target `status` and the wanted final index `position`. The size of the target column is `nextPosition` (dense positions mean `MAX + 1` is the size). The position is clamped from above only: `min(position, size - 1)` inside the same column, `min(position, size)` in another one. Negative and non-integer values are rejected earlier by the request DTO.

| Case                 | Statements                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create               | Insert at `nextPosition` (the end of the column).                                                                                                                                          |
| Delete               | `closeGap`: every card below the removed one moves up by one.                                                                                                                              |
| Move, same position  | Nothing is written.                                                                                                                                                                        |
| Move inside a column | One `UPDATE` over the range between the old and the new position: the moved card takes the new position, the others in the range shift by `-1` (moved down) or `+1` (moved up).            |
| Move to a column     | 1. Open a gap in the target column (shift cards at or below the position by `+1`; skipped when appending). 2. Set `status` and `position` of the card. 3. `closeGap` in the source column. |

Example: column `[A, B, C, D]` at positions 0 to 3. Moving `A` to position 2 in the same column updates positions 0 to 2 in one statement and gives `[B, C, A, D]`.

Shifted cards keep their `updated_at`, because they were not edited; only the moved card gets `updated_at = now()`. If the status changed, the caller also inserts one `status_history` row; a move inside a column writes none.

## Concurrency

Two writers could read the same `MAX(position)` and pick the same slot, and an empty column has no rows to lock. So every board write (create, move, delete) opens a transaction and calls `BoardLockService.lock` first. It runs `SELECT ... FOR NO KEY UPDATE` on the user's `users` row, which serializes that user's board writes, never blocks other users, and does not block a login of the same user (`FOR UPDATE` would). Taking one lock first, always in the same order, prevents deadlocks. The unique constraint is the last line of defense.

## Data flow

```text
PATCH /api/v1/applications/:id/move
  -> ApplicationsService.move (one transaction)
       -> BoardLockService.lock          (lock the user's row)
       -> load the application by id and user_id (404 if not found)
       -> BoardPositionService.moveCard  (renumber the touched columns)
       -> insert status_history          (only if the status changed)
```

If any step fails, the transaction rolls back and nothing is written. The request states the target, not a delta, so repeating it gives the same result.

## Related docs

- [Data model](./data-model.md)
- [apps/api/docs/applications.md](../apps/api/docs/applications.md)
- [apps/api/docs/board.md](../apps/api/docs/board.md)
