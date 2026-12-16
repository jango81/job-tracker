---
name: frontend-testing
description: Rules for writing frontend tests in Job Tracker (React, Vitest, React Testing Library, user-event, MSW, Playwright) - the test pyramid (pure unit, component and hook, e2e), what goes at which level, Arrange-Act-Assert, query priority by role and label, MSW handlers, testing TanStack Query hooks and optimistic updates with rollback, forms, drag and drop, fake timers and dates, Playwright fixtures, isolation and selectors, flaky tests and what not to test. Use whenever writing, reviewing, fixing or refactoring tests in apps/web or apps/e2e, adding a frontend feature or bug fix that needs tests, writing or debugging Playwright e2e specs, or when asked about frontend test quality, coverage or flaky tests, even if the user does not say "testing rules".
---

# Frontend testing rules

A good test tells you quickly and reliably whether the user can still do what they came to do, and when it fails it tells you what broke. Test the app the way a user uses it: what they see, what they click, what they type. Tests are written with the feature, never "later".

Stack: Vitest with jsdom, React Testing Library, `@testing-library/user-event`, MSW for the API in component tests, Playwright for e2e against the real stack.

## Test pyramid

| Level                            | What it covers                                                                                                             | Dependencies                                                       | Where                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------- |
| **Unit** (many)                  | Pure logic: next-step tone and date labels, `moveCardLocally`, pointer-to-path mapping, form-value conversion, zod schemas | None. No React, no DOM, no network                                 | `*.test.ts` next to the file  |
| **Component and hook** (most UI) | A component, form, page or hook as the user sees it: rendering states, interactions, validation, optimistic updates        | jsdom, real providers (QueryClient, router), the API mocked by MSW | `*.test.tsx` next to the file |
| **E2E** (few)                    | Whole user flows across pages against the real api, database and Redis                                                     | The running stack, a real browser                                  | `apps/e2e/specs/**/*.spec.ts` |

Put each check at the lowest level that can catch the bug:

- "Is a date two days from now 'soon'?" - unit test of `getNextStepTone`.
- "Does the form show 'Enter the company name.' and keep focus on the field?" - component test.
- "Does a card moved on the board stay in its new column after a reload?" - e2e, because only the real server proves it.

Don't test the same rule at all three levels. E2E specs cover the main flows of each phase; edge cases of one component belong in component tests.

## Principles

- **Test behavior, not implementation.** Assert on what is on the screen, what the user can do next and which requests left the app. Don't assert on state variables, hook internals, CSS class names, component names or how many times something rendered. A refactor that keeps behavior must not break tests.
- **Isolation.** Every test renders with a fresh `QueryClient` and fresh MSW handlers; nothing leaks between tests through module state, the cache, `localStorage` or the URL.
- **Fast and repeatable.** No real timers or waits; control time with fake timers and `vi.setSystemTime`. No dependency on test order, the machine's time zone or the current date.
- **Self-checking.** Every test has assertions; a test that only renders is not a test.
- **Tests are code.** Shared setup goes into helpers (`renderWithProviders`, builders, handlers), not copy-pasted blocks.

## Structure: Arrange, Act, Assert

```tsx
it('shows the company error and focuses the field when the form is submitted empty', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ApplicationForm mode="create" />);

  await user.click(screen.getByRole('button', { name: 'Add to board' }));

  expect(
    await screen.findByText('Enter the company name.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: /company/i })).toHaveFocus();
});
```

- One Act per test; a second Act is a second test.
- Expected values are literals in the test, not recomputed with the code under test.
- Names state the behavior, the condition and the result: `describe('ApplicationForm')` plus `it('keeps the entered values when the save fails')`. Avoid `works` or `renders correctly`.

## Queries: find things like a user

Use React Testing Library queries in this order of preference:

1. `getByRole` with a `name` - buttons, links, headings, dialogs, textboxes, tabs, options. This also checks accessibility: if you can't find it by role and name, a screen reader can't either.
2. `getByLabelText` - form fields.
3. `getByText` - non-interactive text, such as empty states and messages.
4. `getByTestId` - only when an element has no role, label or text. Treat it as a smell.

- `findBy*` for something that appears after an async update; `queryBy*` only to assert absence (`expect(queryByText(...)).not.toBeInTheDocument()`).
- Scope with `within(column)` instead of indexes like `getAllByRole('article')[3]`.
- Interact with `userEvent.setup()`, not `fireEvent`, so focus, typing and keyboard behave like a browser.

## Providers and the API (MSW)

- One helper renders with the real providers: a new `QueryClient` per call (`retry: false`, `gcTime: Infinity` in tests), a memory router at the given route, and the theme provider.
- MSW `setupServer` starts once in the Vitest setup file with `onUnhandledRequest: 'error'`, so a forgotten handler fails the test instead of hanging. `server.resetHandlers()` runs after each test.
- Default handlers return valid data built with builders (`buildBoard()`, `buildApplication({ nextStepAt: TOMORROW })`). A test overrides only what it needs with `server.use(...)`.
- Responses in handlers must match the API contract: they are parsed by the same zod schemas as in production, so an invalid fixture fails loudly. Error responses use the real Problem Details shape and `type` values.
- Mock at the network level with MSW. Don't `vi.mock` the axios instance, the query hooks or the request functions: that tests the mock, not the app.
- To assert what was sent, capture the request in the handler (`let body; http.patch(url, async ({ request }) => { body = await request.json(); ... })`) and assert on `body`.

## What to test in Job Tracker, first

1. **Optimistic move:** the card appears in the target column immediately; on a `500` it returns to its original column and the error toast with Retry appears; Retry sends the request again; on success the board matches the server. Control the response timing (a deferred promise in the handler) to assert the saving state of the card before the server answers.
2. **Auth refresh:** a `401` triggers one refresh and one retry; two parallel `401`s share one refresh; a failed refresh sends the user to `/login`; `/auth/*` calls are never retried.
3. **Next-step logic:** `getNextStepTone` and the date labels at the boundaries: yesterday 23:59, today 00:00, +2 days 23:59, +3 days 00:00, no date, a time zone where the UTC date differs from the local one.
4. **Forms:** required fields, limits from the entity config, the link rule, server `400` errors mapped to fields by pointer, values kept after a failed save, focus on the first invalid field.
5. **States:** loading, empty, error with retry and not found for every page that loads data.
6. **Contract errors:** a response that fails its zod schema shows the generic error, not a crash.

## Time, dates and timers

- `vi.useFakeTimers({ toFake: ['Date'] })` plus `vi.setSystemTime(new Date('2026-11-09T10:00:00'))` for anything relative to today. Prefer passing `now` into pure functions over faking time at all.
- When a test needs fake timers for timeouts (the toast fade, the 2 s rollback highlight), create user-event with `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` and advance time explicitly.
- Pin the time zone for the test run (`TZ=UTC` in the Vitest config) and add explicit tests for a non-UTC zone where the date math depends on it.

## Drag and drop

- jsdom has no layout, so pointer dragging there needs stubbed rects (`apps/web/test/board-layout.ts`) and proves only the wiring. Test the move logic as a pure function, test the mutation hook with MSW, and test moving with the `Move` button in component tests. There is no keyboard drag.
- Real pointer dragging between columns is an e2e check (Playwright `dragTo` or mouse steps).

## E2E with Playwright

- **Real stack, own data.** Specs run against the real api, database and Redis. Each test gets its own user from the `user` fixture (registered through `page.request`, so the browser context has the refresh cookie) and creates its data through API helpers. Tests never share users or depend on each other, so they run in parallel.
- **Selectors:** `getByRole`, `getByLabel`, `getByText`, the same priority as in component tests. No CSS or XPath selectors.
- **Waiting:** web-first assertions (`await expect(locator).toBeVisible()`) wait automatically. Never use `waitForTimeout` or fixed sleeps.
- **Failures on purpose:** force API errors with `page.route` (for example, fulfil the `move` request with a `500` Problem Details body), not by stopping the server.
- **One flow per test**, named by what the user achieves: `test('moves a card to Interview and keeps it there after a reload')`.
- **Both projects:** flows with a separate mobile UI (stage tabs, the `Move` button) run in the `mobile` project too; others can be tagged desktop-only.
- **Debugging:** use the trace from the first retry (`npx playwright show-trace`). A test that passes only on retry is flaky: find the cause, don't raise retries or timeouts.

## Changing existing tests

A failing test is a signal, not an obstacle. Never change a test just to make the build green. Before editing a failing test, ask: did the behavior it protects change on purpose (a new requirement, a design decision, an API change)?

- **Yes:** update the test with the code in the same commit and say why in the commit body.
- **No:** the test is right; fix the code.
- **Not sure:** stop and ask.

Forbidden ways to get a green build: changing an expected value to match the current output, loosening a query or assertion (an exact name replaced by a regex that matches anything, `toBeInTheDocument` replaced by nothing), `it.skip` / `test.skip` / `test.fixme`, excluding a file in the config, mocking the thing under test, or adding retries, longer timeouts and sleeps to hide flakiness. Report every changed or removed assertion.

A bug found by `qa-tester` or a user gets a test that fails without the fix first, at the lowest level that shows it.

## Anti-patterns

- Snapshot tests of whole components (they pass for the wrong reasons and fail for irrelevant ones).
- Asserting on implementation: hook state, prop values passed to children, CSS class names, render counts.
- `vi.mock` of the API client, query hooks or child components instead of MSW and real children.
- `fireEvent` where `user-event` works; `act()` sprinkled to silence warnings instead of awaiting `findBy*`.
- `getByTestId` as the default query; `container.querySelector`.
- Shared `QueryClient` or MSW handlers that leak between tests.
- `waitFor` around actions, or `waitFor` with an empty callback; fixed sleeps in e2e.
- E2E specs that log in through the UI in every test, depend on order, or reuse one user.
- Testing third-party libraries (that Radix opens a dialog, that zod rejects an empty string) instead of our use of them.

## Checklist before finishing

1. Is each test at the lowest level that can catch the bug?
2. Does each test cover one behavior, with a name that says what broke?
3. Are elements found by role, label or text, and actions done with user-event?
4. Is the API mocked with MSW using contract-valid data, with `onUnhandledRequest: 'error'`?
5. Does each test pass alone, in any order and twice in a row, with time and time zone controlled?
6. Do optimistic mutations have success, rollback and retry tests?
7. Are loading, empty and error states covered for the pages I touched?
8. Do e2e specs use their own user and data, auto-waiting assertions and no fixed waits?
9. Did I run unit, component and e2e tests and report the actual result?
10. If I changed or removed an assertion, did the behavior change on purpose, and did I say so?
