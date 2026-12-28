# Plan: next step end time, reschedule reason and reschedule history

> - **Status:** approved by the user on 2026-12-28; implementation not started.
> - **Design:** [UI design artifact](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130), `project/Detail.dc.html`, view "reschedule".
> - **Dependency:** Branch 2 starts after `fix/web-reschedule-dialog-design` is merged.

This plan is based on reading the code and the design at the time of writing; no tests were run. Re-check the file paths before starting. New files are marked "(new)" or "New".

## 1. Recommended design

- **End:** a nullable `applications.next_step_end_at timestamptz` with a CHECK. The start and end are always written as a pair.
- **History:** a separate table, `next_step_changes`. `GET /applications/:id/history` keeps `items` as it is and gains a second array, `nextStepChanges`.
- **API:** a dedicated `PATCH /api/v1/applications/:id/reschedule`, built like `/move`. Plain `PATCH` learns `nextStepEndAt` but never accepts a reason and never writes history.
- **Web:**
  - The dialog gets Start, End and Reason.
  - The timeline merges the two arrays.
  - There is no optimistic history entry, the same as for stage moves today.
- **Two PRs, API first.** `docs/deployment.md` says Vercel deploys independently of the API pipeline. The web PR must therefore be merged only after the API deploy is live, not just after the API PR is merged.

What the design shows:

- **Timeline entry:** title "Next step moved", the date, then "Technical interview moved to Fri, Nov 13, 10:00 — reason." It has a hollow accent dot, sits above the stage entries, and "Current" stays on the Interview entry.
- **Next step card:** "Wednesday, 14:00–15:30" on desktop and "Wed, Nov 11 · 14:00–15:30" on mobile.
- **`Form.dc.html`:** only a next step date, with no start or end time. Our form already adds an optional time.
- **`DetailM.dc.html`:** draws no reschedule dialog or entry, so the mobile layout is our choice.

## 2. Decisions (approved)

1. **Only the Reschedule dialog writes a history entry,** and only when it moves an existing date to a new date or time. Add, Set date and Mark done write nothing; the design shows no entry for them.
2. **Changing the date in the Edit form writes no entry.** A form edit counts as a correction. Writing one would mean the plain `PATCH` also needs a transaction and a comparison with the stored row.
3. **The Edit form gets no End field,** as in the design. If the date or time changes there, the end is removed, and a hint says so: "Changing the date or time removes the end time (15:30)." If they do not change, the end is kept.

Also decided:

- The reason is at most 200 characters, on one line.
- Start and End are both optional.
- An end after midnight is rejected in the web app.
- The timeline shows only the new time, as in the design.

## 3. Data model and API contract

### End time

`applications.next_step_end_at timestamptz NULL`, plus this CHECK:

```sql
CHECK ("next_step_end_at" IS NULL
   OR ("next_step_at" IS NOT NULL AND "next_step_end_at" > "next_step_at"))
```

The explicit `IS NOT NULL` matters: `end > NULL` evaluates to NULL, and a CHECK accepts NULL.

- _Rejected:_ a duration column. It cannot go out of order, but the API and UI work with end times, and a kept duration makes no sense when the start becomes "no time".

| Case                                                                      | Rule                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------- |
| `nextStepAt` sent without `nextStepEndAt` (older client, API user)        | End becomes `null`, even if the start value is the same |
| `nextStepAt: null` (cleared, Mark done)                                   | End becomes `null`                                      |
| Neither field sent                                                        | Both unchanged                                          |
| `nextStepEndAt` non-null without a non-null `nextStepAt` in the same body | 400 at `#/nextStepEndAt`                                |
| End not after start                                                       | 400 at `#/nextStepEndAt`                                |
| `nextStepEndAt: null` alone                                               | Removes the end                                         |

- The rule needs no read of the stored row, so `PATCH` stays a single column-level `UPDATE`.
- _Rejected:_ shifting the end with the start. The server does not know the user's time zone, so it cannot recognise "no time" and would store 00:00–01:30.
- **Same day and midnight:**
  - The API checks only `end > start`, because it cannot know the local day. The web form has one date, so it enforces the same day.
  - If the end falls on another local day after a time zone change, the card shows "23:00–00:30". The dialog then asks for a valid end and does not drop it silently.
- **"No time" convention:**
  - The form does not allow an end without a start time.
  - A start at local midnight **with** an end is a real time, so it shows as "00:00–01:30".
- **DST:** compare instants, not "HH:mm" strings, and reject a time the clocks skip.
  - `fromDateTimeInputs` does not detect skipped times. Its `Date` constructor behaviour was checked: 03:30 on 2026-03-29 in Helsinki becomes 04:30.
  - The `fix/web-reschedule-dialog-design` branch has a helper that does detect them, `chosenNextStepAt`. Use it on submit for both fields.

### History table

`next_step_changes` (new):

| Column            | Type                                                                  |
| ----------------- | --------------------------------------------------------------------- |
| `id`              | uuid PK                                                               |
| `application_id`  | uuid FK, `ON DELETE CASCADE`                                          |
| `label`           | varchar(200) null, a snapshot, because the label can change later     |
| `previous_at`     | timestamptz NOT NULL                                                  |
| `previous_end_at` | timestamptz null                                                      |
| `new_at`          | timestamptz NOT NULL                                                  |
| `new_end_at`      | timestamptz null                                                      |
| `reason`          | varchar(200) null                                                     |
| `changed_at`      | timestamptz NOT NULL, default `now()`, written as `clock_timestamp()` |

Index: `(application_id, changed_at)`. The previous values are not shown yet, but they cannot be recovered later.

- _Rejected:_ an event kind on `status_history`. It would make `to_status` nullable, and three things break:
  - Tabs already open: the current `statusChangeSchema` requires `toStatus`, so one new entry fails the whole history card.
  - `getAppliedDate`, which reads the first entry into `applied`.
  - The "Current" rule, which looks at `index === 0`.
- With a separate array, old clients simply strip the unknown key.

Current readers of `status_history`:

- **API:** `ApplicationsService.getHistory` and `StatusHistoryMapper`. The writers are `create` and `move`.
- **Web:** `application-history.schema.ts`, `useApplicationHistory`, `applied-date.ts`, `StatusHistoryCard` and `ApplicationDetail`.
- The board API does not read it, and no stats endpoint that does was found.

### Reschedule endpoint

```http
PATCH /api/v1/applications/:id/reschedule
{ "nextStepAt": "2026-11-13T08:00:00Z",
  "nextStepEndAt": "2026-11-13T09:30:00Z",
  "reason": "Recruiter asked to move the call" }
```

It returns `200` with `ApplicationResponseDto`, now including `nextStepEndAt`. Errors are 400, 401, 404 `application-not-found`, 429 and 503. No new problem type is needed.

- `nextStepAt` is required and non-null. `nextStepEndAt` and `reason` are optional; omitted means `null`.
- `reason` uses `@Trim`, `@BlankToNull`, a 200-character limit and `SINGLE_LINE_TEXT_PATTERN`.
- **One transaction:**
  1. Lock the application by `{ id, userId }` with `for_no_key_update`, the lock mode `RecruiterContactsService.lockOwnedApplication` uses. None found gives 404.
  2. If the start and end both equal the stored values, write nothing and return the application.
  3. Update the pair.
  4. If there was a previous date, insert the change row.
- The board lock is not needed, because positions do not change.
- **Retries are safe:** the body is a target, so a retry after a lost answer adds no second entry.
- **No stored date** (for example, marked done in another tab): the date is set without an entry, since nothing was moved.
- _Rejected:_ `reason` on the plain `PATCH`. It is not an application field, and it would give a field update a hidden side effect.
- _Rejected:_ `POST`. The repo's `/move` is an idempotent `PATCH`.

### History response

```json
{
  "items": [
    {
      "id": "…",
      "fromStatus": "screening",
      "toStatus": "interview",
      "changedAt": "…"
    }
  ],
  "nextStepChanges": [
    {
      "id": "…",
      "label": "Technical interview",
      "previousAt": "2026-11-11T12:00:00.000Z",
      "previousEndAt": "2026-11-11T13:30:00.000Z",
      "newAt": "2026-11-13T08:00:00.000Z",
      "newEndAt": "2026-11-13T09:30:00.000Z",
      "reason": "Recruiter asked to move the call",
      "changedAt": "2026-11-09T10:00:00.000Z"
    }
  ]
}
```

The board response does not change: cards show only the day, and "overdue" goes by calendar day.

## 4. Steps

When this plan was written, local `main` (1a0ae59) was behind `origin/main` (2044faa). Create both branches from an updated `main`. Docs go in the same commit as the code they describe.

### Branch 1: `feature/api-next-step-reschedule` (`backend-developer`)

- [ ] **1. End time.** Commit: `feat(api): store the end time of the next step`
  - New migration `…-AddApplicationNextStepEndAt.ts` with the column and CHECK. `down` drops both.
  - Change `application.entity.ts`, `application.constraints.ts`, `create-application.dto.ts` (`UpdateApplicationDto` inherits it), `application-response.dto.ts`, both `interfaces/*application*` types and `application.mapper.ts`.
  - New cross-field decorator with a spec in `apps/api/src/common/decorators/`, following `is-web-link.decorator.ts`. A malformed start must report only its own error.
  - Tests:
    - DTO specs, and the mapper spec for every row of the table above.
    - `test/database/schema.e2e-spec.ts`: the CHECK rejects an end without a start, and an end equal to or before it.
    - `test/applications.e2e-spec.ts`.
    - Two mapper tests that pin `{ nextStepAt }` alone change on purpose; say so in the commit body.
  - Docs: `apps/api/docs/applications.md`, `docs/data-model.md`.

- [ ] **2. History table and read.** Commit: `feat(api): return next step changes in the application history`
  - New migration `…-CreateNextStepChanges.ts`, `next-step-change.entity.ts` with constraint names, a response DTO and a builder.
  - Extend `StatusHistoryResponseDto`, `StatusHistoryMapper`, `getHistory` (the second query is also scoped by owner) and `applications.module.ts`.
  - Tests:
    - Mapper and service specs.
    - `test/application-history.e2e-spec.ts`: `items` unchanged, order, and another user gets 404. Its exact-body assertion gains the new array on purpose.
    - `APPLICATION_TABLES` in `test/database/migrations.e2e-spec.ts`, and the cascade delete.

- [ ] **3. Endpoint.** Commit: `feat(api): add the reschedule endpoint`
  - New `reschedule-application.dto.ts` with a spec, `ApplicationsService.reschedule`, and the controller route with OpenAPI.
  - The log line holds ids only: never the reason or label.
  - Tests:
    - New `test/application-reschedule.e2e-spec.ts`: 200, 400 for each field, 401, a foreign id gives 404 and changes nothing, a repeated request writes one entry, an end-only change writes an entry, and no stored date writes none.
    - New `test/database/reschedule-transaction.e2e-spec.ts`: a failed insert rolls back the date, and two concurrent reschedules give a correct chain of previous and new values.
  - Docs: `applications.md`, and `errors.md` if its endpoint lists need it.

Then run `code-reviewer` and `security-reviewer`. The user merges, and the API deploy must be live before Branch 2 is merged.

### Branch 2: `feature/web-next-step-reschedule` (`frontend-developer`)

Start after `fix/web-reschedule-dialog-design` is merged. That branch was still uncommitted when this plan was written, so re-check `NextStepDialog.tsx`, `next-step-summary.ts` and `formatNextStepShortLine` first.

- [ ] **4. Read and show the end.** Commit: `feat(web): show the end time of the next step`
  - `application.schema.ts` gets `nextStepEndAt`, nullable with a `null` default, so pages still load if the API is rolled back.
  - Add an optional end to the line formatters in `shared/lib/next-step/next-step.ts`, and pass it through `NextStepCard` and `ApplicationDetail`.
  - Tests: a range, midnight with an end, an end on another local day, no end. Update the MSW builders.

- [ ] **5. Protect the end in the Edit form.** Commit: `feat(web): keep the next step end time in the edit form`
  - `toUpdateApplicationBody` takes the saved application and omits `nextStepAt` when the date and time inputs are unchanged. The API then keeps the end.
  - Show the hint in `ApplicationForm.tsx`.
  - Tests: `application-form-values.test.ts`, `ApplicationForm.test.tsx`. Assertions that expect `nextStepAt` in every edit body change on purpose.

- [ ] **6. Timeline.** Commit: `feat(web): show reschedules in the status history`
  - `application-history.schema.ts` gets `nextStepChanges`, defaulting to `[]`.
  - New pure `pages/application-detail/model/history-entries.ts` with tests: merges the two ordered lists by time; on a tie the stage change comes first.
  - `StatusHistoryCard` shows the title, date, "{label} moved to {time}" and the reason as plain text that wraps, with a hollow accent dot. "Current" goes to the newest **stage** entry. `getAppliedDate` is untouched.
  - Tests: a reschedule above the current stage, no label, no reason, markup shown literally.

- [ ] **7. End in the dialog.** Commit: `feat(web): add an end time to the next step dialog`
  - Extend `next-step-form.schema.ts`, the resolver and `NextStepDialog.tsx` in all three modes. Messages: "End time must be after the start time." and "Choose a start time."
  - Every next step save sends the start and end together, and Mark done sends `null` for both plus the label. Rollback and hand-over then always cover the pair.
  - Add the field to `SAVABLE_FIELDS` but not to `BOARD_CARD_FIELDS`.
  - Tests: the schema, the DST cases, clearing the end, an unchanged submit, and rollback of the pair. The exact `PATCH` body assertions change on purpose.

- [ ] **8. Reason and endpoint.** Commit: `feat(web): reschedule with a reason`
  - New `rescheduleApplication` in `application.requests.ts`, and a reason limit in `application-limits.ts`.
  - `useSaveApplicationFields` gets a configurable send function. The reason travels in the mutation variables, never in the cached fields or rollback values, so Retry sends the same reason.
  - Keep one mutation key, `applicationWriteKeys.nextStep`, for reschedule, add, set date and Mark done.
  - Reschedule mode only: the Reason field and the sentence "The change is added to the status history."
  - A reason typed without a new time shows an error instead of being lost.
  - Tests: the request body, blank reason to `null`, Retry keeps the reason, a waiting Mark done after a failed reschedule, 404, and the reason never logged.

- [ ] **9. E2E and docs.** Commit: `test(e2e): cover reschedule with an end time and a reason`
  - `apps/e2e/specs/application-detail.spec.ts`: the save now goes to `/reschedule`. Check the range, reason and history entry after a reload, on desktop and mobile.
  - Docs: `apps/e2e/docs/e2e.md`, `docs/frontend.md`, and `apps/web/docs/mvp-plan.md` (18.4, 18.7 and the "Out of scope" line, which now reverse).

Then run `code-reviewer`, `fsd-reviewer` and `security-reviewer`.

### Done when

- [ ] `pnpm lint`, `pnpm test`, `pnpm build`, the API e2e suite and the Playwright suite pass
- [ ] Both migrations run up and down
- [ ] `graphify update .` has been run after the code changes

## 5. Risks and edge cases

- **CHECK and rollback:** an API version older than Branch 1 can break the CHECK, giving a 500, when it reschedules or clears a row that has an end. No end is written by our web app until Branch 2 ships, so the risk is only a rollback past Branch 1 after that. In that case fix forward.
- **Tabs open during the release:** an old Edit form always sends `nextStepAt`, so saving any field there removes the end. An old dialog reschedules without an entry. Both are accepted as short-lived.
- **Down migration** loses stored ends and reschedule entries. Production never reverts migrations.
- **New table permissions:** the production API role needs default privileges on new tables. `docs/deployment.md` describes the check; production was not verified.
- **Free text:** rendered as plain React text, with control and bidi characters rejected, never logged, and reachable only through an owned application.
- **History growth:** not paginated, the same accepted risk as `status_history` today, limited by the rate limit.
- **Failed save:** no entry was shown, so there is none to roll back. The history reloads after the last pending write.

## 6. Out of scope

- Reminders, calendar export, the "Video call with …" line, and overnight steps in the UI.
- Editing or deleting history entries, notes on stage changes, and history pagination.
- History for Add, Set date and Mark done (see decision 1).
- Fixing `fromDateTimeInputs` for every caller. The Edit form still shifts a skipped DST time silently, which deserves a separate small fix.
