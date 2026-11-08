---
name: backend-testing
description: Rules for writing backend tests in Job Tracker (Nest.js, TypeORM, PostgreSQL, Vitest) - the test pyramid (unit, integration, e2e), isolation, speed, repeatability, the Arrange-Act-Assert structure, naming, test data, mocking, and what not to test. Use whenever writing, reviewing, fixing or refactoring backend tests, adding a feature or bug fix that needs tests, deciding what level a test belongs to, or when asked about test quality, coverage or flaky tests, even if the user does not say "testing rules".
---

# Backend testing rules

A good test tells you quickly and reliably whether the behavior still works, and when it fails it tells you what broke. Every rule below serves one of those two goals. Tests are written alongside the feature, never "later".

Stack: Vitest, `@nestjs/testing`, supertest for HTTP, a real PostgreSQL for integration and e2e tests.

## Test pyramid

Write many cheap tests at the bottom and few expensive ones at the top.

| Level                  | What it covers                                                                                              | Dependencies                                                                                                | Speed                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------- |
| **Unit** (most tests)  | One service, mapper or pure function: business rules, edge cases, error paths                               | All collaborators (repositories, other services, clock) replaced with test doubles. No database, no network | Milliseconds           |
| **Integration** (some) | Code together with a real PostgreSQL: TypeORM queries, transactions, migrations, constraints                | Real database, everything else real or faked                                                                | Tens to hundreds of ms |
| **E2E** (few)          | A full HTTP request through the real Nest app: routing, guards, validation, DTO serialization, error format | Real app and database, driven by supertest                                                                  | Slowest                |

Choosing the level: put each check at the lowest level that can actually catch the bug. A branching business rule belongs in a unit test. "Does this query return the right rows" or "is the whole card move one transaction" needs a real database, so integration. "Does `/api/v1/applications/:id` reject another user's application with the unified error format" is a contract through the whole stack, so e2e. Do not test the same rule at all three levels.

Controller tests are thin: check that the controller calls the service with the right arguments and maps the result; the logic itself is tested in the service.

## Principles

- **Isolation.** Tests never depend on each other or on run order. Each test creates the data it needs and does not leave state behind. Use `beforeEach` to build fresh objects; in database tests, reset state between tests (truncate or roll back a transaction). Never share mutable state through module-level variables.
- **Fast.** Unit tests must run in milliseconds; slow tests stop being run. No real timers, no `sleep`, no I/O in unit tests. Share expensive setup (starting the app, connecting to the database) once per file or suite, not per test.
- **Repeatable.** The same result at any time, on any machine. Do not depend on the current time, randomness, test ordering or an external service. Inject a clock and use `vi.useFakeTimers()` / `vi.setSystemTime()` for anything date-related (the overdue and upcoming next step logic is a key case). Seed or stub random values. Pure unit tests never touch a real database.
- **Self-checking.** A test decides pass or fail by itself through assertions. Never rely on reading logs or inspecting state by hand. A test without an assertion is not a test.
- **Tests are code.** Apply the same standards as production code: readable, no copy-pasted blocks, helpers for repeated setup. See "Test data" below. Keep helpers simple; if a test needs a lot of logic to run, simplify the design under test instead.

## Structure: Arrange, Act, Assert

Every test has three visible parts, separated by blank lines (add `// Arrange` style comments only when the test is long):

```ts
it('throws NotFoundException when the application belongs to another user', async () => {
  // Arrange
  const application = buildApplication({
    id: APPLICATION_ID,
    userId: OWNER_ID,
  });
  applicationsRepository.findOne.mockResolvedValue(application);

  // Act
  const move = service.moveCard(OTHER_USER_ID, APPLICATION_ID, {
    status: Status.INTERVIEW,
  });

  // Assert
  await expect(move).rejects.toThrow(NotFoundException);
});
```

- One Act per test. If you need a second Act, it is a second test.
- Keep Arrange short; push repetition into builders and `beforeEach`.
- Do not put logic (loops, conditionals, calculations that mirror the code under test) into the Assert part. Compare against a literal expected value, otherwise a bug can be copied into the test.

## Golden rules

- **One scenario per test.** One behavior, one reason to fail. A failing test name should tell you what broke. Several `expect` calls are fine when they describe the same outcome (for example, the status and `board_order` of the moved card).
- **Clear names.** The name states the behavior, the condition and the expected result, in the spirit of `MethodName_StateUnderTest_ExpectedBehavior`. In Vitest this reads best as a `describe` for the method plus an `it` for the rest:
  ```ts
  describe('ApplicationsService.moveCard', () => {
    it('recalculates board_order of the target column when a card is dropped between two cards', ...)
    it('writes one StatusHistory record when the status changes', ...)
    it('throws NotFoundException when the application belongs to another user', ...)
  });
  ```
  Avoid names like `works`, `test1` or `should work correctly`.
- **Test behavior, not implementation.** Assert on what the code returns, what state it leaves, which errors it throws and which side effects cross the boundary (a saved record, an HTTP status). Do not assert which private methods ran, in what order internal calls happened, or how many times a helper was called, unless that call is itself the contract (for example, "the history record is written"). A refactor that keeps behavior should not break tests.
- **No magic values.** Name constants and builders so the data explains itself: `OWNER_ID`, `FUTURE_NEXT_STEP_DATE`, `overdueApplication`. If a value matters to the test, it is visible in the test; if it does not matter, a builder default hides it.
- **Do not chase 100% coverage.** Coverage shows what is untested, not what is well tested. Do not write tests for getters, plain DTOs, framework wiring or trivial delegation. Focus on the critical scenarios below and on every bug you fix (add a regression test that fails without the fix).

## Test data and doubles

- Create data with builder or factory functions with sensible defaults and overrides (`buildApplication({ status: Status.OFFER })`), kept in a shared `test` helpers folder. Do not copy-paste large object literals between tests.
- Use test doubles at the boundary of the unit: repositories, external services, the clock. Prefer simple fakes or `vi.fn()` stubs set up per test. Do not mock the thing you are testing, and do not mock pure functions or DTOs; use the real ones.
- Reset mocks between tests (`vi.clearAllMocks()` in `afterEach`, or `restoreMocks` / `clearMocks` in the Vitest config) so call history never leaks.
- Integration and e2e tests use a dedicated test database (never a development or production one), created from the real migrations so the migrations themselves are exercised.

## What to test first in Job Tracker

These business scenarios carry the most risk; cover them before anything else:

1. Moving a card: status update, `board_order` recalculation and the StatusHistory write happen in a single transaction, and nothing is persisted if one step fails (integration test with a real database).
2. Ownership: every endpoint rejects access to another user's application (service unit test plus an e2e check of the response).
3. Validation: invalid DTOs are rejected with the unified error format.
4. Next step date: overdue and upcoming classification, with a fixed clock and boundary dates (today, yesterday, the edge of the "upcoming" window).
5. Error paths: not found, forbidden and conflict cases, not only the happy path.

## Changing existing tests

A failing test is a signal, not an obstacle. Never change a test just to make the build green.

Before editing a test that fails, answer one question: did the behavior this test protects change on purpose (a new requirement, a changed API contract, an approved plan)?

- **Yes.** Update the test together with the code in the same commit, and say in the commit body why the expectation changed.
- **No.** The test is right and the code is wrong. Fix the code.
- **Not sure.** Stop and ask the user. Do not guess.

Allowed without that question: mechanical updates after a refactor that keeps behavior (renamed method, moved file, new constructor argument), as long as the assertions stay the same. If you have to change an assertion during a pure refactor, the behavior changed after all; go back to the question above.

Forbidden ways to get a green build:

- Editing an expected value to match whatever the code returns now.
- Removing, loosening or commenting out an assertion (an exact value replaced by `toBeDefined()`, `expect.anything()` or a wider range).
- Deleting or skipping (`it.skip`, `it.todo`) a failing test, or excluding it in the Vitest config.
- Mocking or stubbing the very thing the test is meant to verify.
- Adding retries, longer timeouts or `sleep` to hide a flaky or failing test instead of finding the cause.

Deleting a test is fine only when the behavior it covered was removed on purpose, or when an equal or stricter test replaces it. Report every changed or removed assertion in your summary.

## Anti-patterns

- Editing, weakening or skipping a failing test to get a green build (see "Changing existing tests").
- Tests that pass only in a specific order or only after another test created data.
- `setTimeout` / `sleep` waits, or assertions on `new Date()` and `Math.random()` without control.
- Asserting on mock call details when a result or state could be asserted instead.
- One giant test that checks many unrelated behaviors.
- Conditionals, loops or `try/catch` inside a test body (a `try/catch` can silently swallow the failure; use `rejects.toThrow`).
- Snapshot tests used to avoid thinking about the expected value.
- Skipped (`it.skip`) or commented-out tests left in the repo. Fix or delete them.
- Sharing one database row or fixture between tests and mutating it.

## Checklist before finishing

1. Is each test at the lowest level that can catch the bug?
2. Does each test cover one scenario and have a name that says what broke when it fails?
3. Does it follow Arrange, Act, Assert with a single Act and literal expectations?
4. Does it pass alone, in any order, and twice in a row (no hidden state, no real time or randomness)?
5. Does it assert behavior rather than internal calls?
6. Is test data named, built by helpers and free of unexplained magic values?
7. Do the critical scenarios above have tests, including error paths?
8. Did I run the suite and report the actual result?
9. If I changed or removed an existing assertion, did the behavior really change on purpose, and did I say so in the report?
