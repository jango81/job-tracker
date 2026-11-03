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

## Backend rules

- Business logic lives in services; controllers stay thin.
- Never expose TypeORM entities through the API; use DTOs.
- Use `class-validator` for request validation and `class-transformer` for serialization.
- Write JSDoc for DTOs and for all service methods.
- Use `@nestjs/swagger` decorators on every endpoint.
- Version the API in the URI path, major only: `/api/v1/...`. Breaking changes need a new major version; additive changes stay in the current one.
- Use one unified error response format across all endpoints: RFC 9457 problem details. Read `apps/api/docs/errors.md` before adding or changing any error response.
- Schema changes ONLY through new TypeORM migrations. Never edit an existing migration.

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

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
