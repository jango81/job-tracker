# Job Tracker

A web app for keeping a job search organized. Job applications move across a kanban board through hiring stages. Each application stores the company, vacancy link, notes, recruiter contacts and the date of the next step.

This is a portfolio project and the first feature of a larger job-search helper service (AI vacancy matching and interview prep are planned later). Code quality, tests and a clear README matter as much as features.

## Tech stack

- **Backend:** Nest.js, PostgreSQL, TypeORM, Redis, OpenAPI
- **Frontend:** React, TypeScript, Vite, TanStack Query, dnd kit
- **Testing:** Vitest, React testing library

## Key behaviors

- Moving a card between columns updates status, recalculates `board_order` and writes to StatusHistory in a single transaction.
- Every endpoint checks that the application belongs to the authenticated user.
- The frontend updates the board optimistically and rolls back on API errors.
- Overdue and upcoming next steps are highlighted on cards.

## Conventions

- Everything is written ONLY in English: code, identifiers, comments, JSDoc, documentation, README, commit messages, error messages and UI texts.
- TypeScript strict mode; no `any` without a comment explaining why.
- Small, focused commits with clear messages (see "Commits" below).

## Commits

- Never commit on your own initiative. Create a commit only when the user explicitly decides and asks for it.
- Never push, amend, or rewrite history unless the user explicitly asks.
- One logical change per commit; keep commits small and focused.
- Use Conventional Commits: `type(scope): short description` (types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`).
- Subject line in imperative mood, up to 72 characters, no trailing period.
- Add a body when the reason for the change is not obvious from the subject.
- Code, tests and related docs for a change go in the same commit.
