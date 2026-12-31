# MVP plan: frontend

Last updated: 2026-12-31

This plan covers the frontend of the Job Tracker MVP: phases 11–20, built in `apps/web` from the [UI design](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130). The backend phases 0–12 are in [apps/api/docs/mvp-plan.md](../../api/docs/mvp-plan.md). All phases are done, so this file keeps only the task numbers, decisions, accepted limits and design differences. The API is the source of truth for data, limits and validation: where the design differs from it, the app follows the API.

## Phase order

| #   | Phase                               | Branch                           | Done |
| --- | ----------------------------------- | -------------------------------- | ---- |
| 11  | Web skeleton and CI                 | `chore/web-setup`                | ✅   |
| 12  | Theme tokens and UI kit             | `feature/web-ui-kit`             | ✅   |
| 13  | API client and authentication       | `feature/web-auth`               | ✅   |
| 14  | E2E tests with Playwright           | `test/web-e2e`                   | ✅   |
| 15  | Board view                          | `feature/web-board`              | ✅   |
| 16  | Drag and drop with optimistic moves | `feature/web-board-dnd`          | ✅   |
| 17  | Application form                    | `feature/web-application-form`   | ✅   |
| 18  | Application detail                  | `feature/web-application-detail` | ✅   |
| 19  | Contacts page                       | `feature/web-contacts-page`      | ✅   |
| 20  | Frontend documentation              | `docs/frontend`                  | ✅   |

On the frontend the same rule holds: the board and moving cards come first, the contacts page last.

## Screens

The design is implemented in `apps/web`. Each screen is designed in light and dark, desktop (1440 px) and mobile (390 px):

| Screen              | What it shows                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in / sign up   | Two-pane page (product pitch + form), `Sign in` / `Create account` tabs, inline error alert                                                                                                           |
| Board               | Sidebar (Board, Contacts, disabled "Soon" items), search, next-step filter chips, stage columns with counts, cards with a next-step chip and contact count, error toast with Retry                    |
| Empty board         | "Start your search" empty state with an `Add application` button                                                                                                                                      |
| Application detail  | Header with stage selector, Edit and More actions; Next step card (Reschedule, Mark done); Vacancy; Notes (inline edit); Status history; Recruiter contacts (inline add); AI slot                     |
| Create / edit form  | Company, role, vacancy link, stage (create only), next step and date, notes; inline errors with an error summary; autofill from the link (create only, 17.7); company logo preview with `Remove logo` |
| Contacts            | Searchable list of contacts with a detail panel                                                                                                                                                       |
| Components & states | Status badge, date chip, card and column states, contact item, timeline, form field, buttons, toast                                                                                                   |

On mobile the board shows one stage at a time (stage tabs), each card is moved with its `Move` button instead of drag and drop (the desktop cards have the button too), and `New` is a floating action button.

## Frontend conventions

Contracts shared by the frontend phases. General frontend rules (architecture, accessibility, security, tests, layout, copy) live in [`.claude/agents/frontend-developer.md`](../../../.claude/agents/frontend-developer.md). The review steps are in workflow 1a of [agent-workflows.md](../../../docs/agent-workflows.md).

- **Routes:** `/login`, `/` (board), `/applications/new`, `/applications/:id`, `/applications/:id/edit`, `/contacts`. Every route except `/login` requires a session.
- **Data:** TanStack Query only, no global store. Query keys: `['board']`, `['application', id]`, `['application', id, 'history']`, `['contacts']`, `['extraction-availability']` (17.7), `['me']`.
- **Tasks:** each phase was split into tasks (`N.k`). The numbers are kept because code and docs cite them.

## 11. Web skeleton and CI

- **Branch:** `chore/web-setup`
- **Tasks:** 11.1 Template removal and TypeScript setup; 11.2 Dependencies; 11.3 Dev proxy; 11.4 Folder structure and router; 11.5 CI
- **Slices stay in the page until a second consumer (11.4).** Deleting an application, rescheduling, the status history card, contacts, notes editing and board filters are page-local. They move to `features` or `widgets` only when a second place needs them.

## 12. Theme tokens and UI kit

- **Branch:** `feature/web-ui-kit`. The result is described in [web-ui-kit.md](../../../docs/web-ui-kit.md).
- **Tasks:** 12.1 UI library; 12.2 Theme tokens and typography; 12.3 Theme switch; 12.4 Shared components; 12.5 Next-step tone
- **Stage dots (12.2):** the Wishlist teal is our own choice, not from the design. The light Rejected dot has a contrast below 3:1; this is accepted, because the dot always sits next to the stage name.

## 13. API client and authentication

- **Branch:** `feature/web-auth`. The result is described in [authentication-flow.md](../../../docs/authentication-flow.md).
- **Tasks:** 13.1 Axios instance and transport; 13.2 Response contracts with zod; 13.3 Token refresh and session bootstrap; 13.4 Sign in and sign up page; 13.5 Logout, route guard and fallback routes; 13.6 Cross-tab refresh lock; 13.7 Request timeouts; 13.8 Session changes across tabs
- **Left out of the sign-in page (13.4):** a name field (the API has no display name), password reset and a terms line.

## 14. E2E tests with Playwright

- **Branch:** `test/web-e2e`. The result is described in [e2e.md](../../e2e/docs/e2e.md).
- **Tasks:** 14.1 Playwright setup; 14.2 Test stack and global setup; 14.3 Isolation and rate limits; 14.4 Conventions and failure artifacts; 14.5 Auth specs; 14.6 Commands; 14.7 CI job
- **Chromium only (14.1).** Firefox and WebKit are out of scope for the MVP.

## 15. Board view

- **Branch:** `feature/web-board`
- **Tasks:** 15.1 App shell; 15.2 Board data and header; 15.3 Stage columns; 15.4 Application cards; 15.5 Search and filters; 15.6 Empty board; 15.7 Mobile layout; 15.8 Loading and error states; 15.9 E2E
- **No CSV import on the empty board (15.6),** because the API has none.

## 16. Drag and drop with optimistic moves

- **Branch:** `feature/web-board-dnd`. The move flow is described in [frontend.md](../../../docs/frontend.md#moving-a-card).
- **Tasks:** 16.1 Dependencies and sensors; 16.2 Sortable cards and drop position; 16.3 Drag overlay and drop visuals; 16.4 Optimistic move mutation; 16.5 Pending and rollback card states; 16.6 Move button and stage picker; 16.7 E2E
- **No keyboard drag (16.1):** it needs its own arrow-key targets, page scrolling and cancel rules, which is too much for what it gives. The `Move` button (16.6) covers it.
- **Why `ApplicationCard` is memoized (16.2).** Measured with the React Profiler on a production build, with 100 cards (40 in one stage) and a 4x CPU slowdown:
  - Without `memo`, the cards were 50 to 62% of the commit time. The p95 commit was 75 ms over a long stage and 71 ms across stages.
  - With `memo`, no card renders during those drags, and the p95 is 22 and 16 ms. Picking up and dropping still has a p95 of 58 ms (97 ms before), which is not spent in the cards.
- **Error toast (16.4):** it closes after 8 s, while the design keeps it until dismissed. The toast lives above the router, so a company name could otherwise stay on screen after a sign-out.
- **No "Saving…" label (16.5),** unlike the design: it does not fit one line of a stage, so the card would grow on most drops.
- **Accepted (16.5):** the muted text of a dimmed card is below 4.5:1 in the light theme while the save runs. Leaving the board during a save loses the red border of a failure; the toast still shows.
- **Accepted (16.6):** a pointer press that leaves the focus in place, such as a swipe, clears the remembered `Move` button, so its focus is not restored if the card then loses it.
- **Accepted (16.6):** the "Moved {company} to the end of {stage}." announcement stays after a failed save, because the error toast reports the failure.
- **Design difference (16.6):** the `Move` icon is Lucide `ArrowLeftRight`, not the design's own glyph; kept for now.
- **Open manual checks,** which no test covers:
  - 16.3 and 16.4: touch dragging, the wheel over the stages during a mouse drag, and that cards do not slide back after a drop.
  - 16.6: long company names, the tilt of a lifted card, a touch long press, the bottom sheet on a short screen, and the screen reader order of the link and `Move`.

## 17. Application form

- **Branch:** `feature/web-application-form`; 17.7 was added after the MVP on `feature/web-vacancy-autofill`
- **Tasks:** 17.1 Dependencies and shared form; 17.2 Fields and stage; 17.3 Validation; 17.4 Server error mapping; 17.5 Save and navigation; 17.6 E2E; 17.7 Autofill from the vacancy link
- **Midnight means "no time" (17.2).** The API has no "has time" flag, so a deliberate 00:00 reads back as the date only (accepted).
- **No contacts in the form (17.2):** they are managed on the detail page only, which avoids a multi-request save with partial failures.
- **Links are checked by pattern, not `z.url()` (17.3),** which disagrees with the API validator in both directions. The host is not checked, so `http://localhost` passes the form and gets the API's `400`.
- **The error summary has no `role="alert"` (17.3),** unlike the design, because each field announces its own message.
- **Accepted (17.4):** the fields stay editable during a save, so an edited field can get the error of the submitted value until its next edit or the next submit.
- **Known limit (17.6), not tested:** Safari does not focus a button on click, so the date re-check can still move the submit button and lose the click. The same case was not measured for Cancel on mobile.
- **Autofill (17.7):** the API and its limits are in [vacancy-extraction.md](../../api/docs/vacancy-extraction.md), the design in the ["Job Tracker" artifact](https://claude.ai/artifact/WbmNCAtntjzMo5S6YBD6XH) (`project/Autofill.dc.html`, `project/AutofillSpec.dc.html`). Differences from the design:
  - The attempts counter has no skeleton, and empty Notes get no "Not found" tag.
  - Role is a growing textarea only when autofill is on. Enter does nothing there, and a pasted line break becomes a space.
  - "Use this" and "Keep mine" move the focus to the field, and Undo moves it to the Autofill button, because the pressed button disappears.
  - Undo also restores the fields that the last run cleared, unless the user has edited them since.
  - The form also shows the company logo with `Remove logo` (`ui/LogoPreview.tsx`), which is not in the design; the edit form uses it to remove a saved logo. After `Remove logo`, Undo brings no logo back, not even an earlier one.

## 18. Application detail

- **Branch:** `feature/web-application-detail`
- **Tasks:** 18.1 Data and not-found page; 18.2 Header and stage change; 18.3 More actions and delete; 18.4 Next step card and reschedule; 18.5 Vacancy; 18.6 Notes editing; 18.7 Status history; 18.8 Recruiter contacts; 18.9 Placeholder card and mobile layout; 18.10 E2E
- **Approved exceptions to optimistic updates:** deleting an application (18.3) and adding or editing a contact (18.8) wait for the server. A failed contact save therefore keeps the form and the typed text.
- **Accepted limits:**
  - 18.3: Back can still reach an older history entry of a deleted application, which shows not found. If the user leaves during a delete that then fails, the card stays and the failure is only logged.
  - 18.4: the next-step chip uses the time of the last load or write, so on a page left open past midnight it can be a day late. The board has the same limit. A half-typed time that fires no change event does not update the dialog summary (not seen in Chromium).
  - 18.6: an open draft is lost when the page is left. Save without typing after a background reload sends the old draft. The hint says "Ctrl + Enter" on macOS too. "Notes saved." stays after a rollback.
  - 18.8: the `POST` is not idempotent, so a retry after a lost answer can add a contact twice. A phone such as "+44 (0)20…" gives a wrong `tel:` number. Each contact write also reloads the history. A draft is lost with Cancel, Escape or leaving the page.
  - 18.9: a touch phone with a hardware keyboard saves a move on each arrow key in the native select. The focus on Edit is lost when the layout crosses 768px. The system picker of a real phone needs a manual check.
- **Design differences:**
  - 18.4: no end time, reason or history entry, because the API stores none of them; they are planned in [next-step-reschedule.md](../../../docs/plans/next-step-reschedule.md). The quick picks are 44 px high, not 36 px.
  - 18.5: the date line is "Saved Oct 19", without the colon.
  - 18.6: the limit is 10000 characters as in the API, not 2000. Spaces are kept (`pre-wrap`, not `pre-line`), and the buttons are 44 px high, not 40 px.
  - 18.7: a generated text replaces the stage title and the notes. The year and the "Current" tag show at every width. The tag shape, text size and spacing differ slightly.
  - 18.8: no role chips or role line; a profile link and a note are added. The email text is the link, Add is hidden while the form is open, the controls are 44 px high and the form has one column.
  - 18.9: mobile keeps the app top bar and has More actions. The side column is 340px (300px in the design), the gaps are 16px (20px), the select text is 16px (15px), and the match card has one text for all widths.

## 19. Contacts page

- **Branch:** `feature/web-contacts-page`
- **Tasks:** 19.1 Contacts list and detail panel; 19.2 Search; 19.3 Empty states; 19.4 Mobile list and detail; 19.5 Add contact link; 19.6 E2E
- **No `contact` entity:** the contact schema and the contact list query stay in `entities/application`.
- **Accepted risk (19.2):** the text in `?q=` may be a person's name or email, and it stays in the tab's browser history after sign-out. It is only what the user typed, and the sign-in return path leaves it out.
- **To be confirmed (19.2):** the design has only the "All" copy for an empty mobile search, so these two texts are our own (`no-results-copy.ts`):
  - Applications: "No applications match “{q}”", with the hint "Try a company or a role."
  - Contacts: "No contacts match “{q}”", with the hint "Try a contact’s name, company or email."
- **Not restored (19.4):** the scroll position of the list, because the app has no scroll restoration yet.
- **`Add contact` only opens the application page (19.5),** because that page has no URL state for an open contact form.

## 20. Frontend documentation

- **Branch:** `docs/frontend`
- **Tasks:** 20.1 README; 20.2 Frontend architecture doc

## Out of scope for the MVP

- Features shown in the design but left out: user display name, password reset and email-link sign-in, next-step end time and reschedule reasons, notes on history entries, vacancy source, salary and location, contact roles and role chips, a contact log, shared contact records across applications, CSV import.
