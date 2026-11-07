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
- Services never throw Nest `HttpException`s; they throw domain exceptions (subclasses of `DomainException`, for example `InvalidRefreshTokenException`). The global filter maps them to problem details. Shared error infrastructure lives in `src/exceptions/`; module-specific exceptions live in `src/<module>/exceptions/`.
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

## Branches

- `main` holds only merged, working code. Never commit directly to `main`.
- Do each feature, fix or other change in its own branch created from an up-to-date `main`. One branch per logical change.
- Name branches `type/short-kebab-description`, matching the commit types (`feature/` stands for `feat`):
  - `feature/authentication`, `feature/kanban-board`
  - `fix/board-order-recalculation`
  - `docs/api-error-format`
  - `refactor/...`, `test/...`, `chore/...`
- If work starts while on `main`, create the branch first, before any changes.
- Never merge, rebase onto `main`, or delete a branch on your own initiative. Merging happens only when the user explicitly decides and asks for it.

## Agent workflows

Agents live in `.claude/agents/`. The main session orchestrates them: it picks the workflow, passes context between agents and reports results to the user.

### Agents at a glance

| Agent               | Role                                                   | Writes files          |
| ------------------- | ------------------------------------------------------ | --------------------- |
| `planner`           | Implementation plan before non-trivial work            | No                    |
| `backend-developer` | Nest.js code, DTOs, TypeORM, migrations, backend tests | Yes (`apps/api` only) |
| `devops-engineer`   | Docker, docker-compose, GitHub Actions                 | Yes (no app code)     |
| `refactor-cleaner`  | Dead code, unused deps, duplicates                     | Yes                   |
| `code-reviewer`     | Quality review of the diff                             | No                    |
| `security-reviewer` | Security review of the diff                            | No                    |
| `doc-updater`       | README, `docs/` codemaps, API docs                     | Yes (docs only)       |

### General rules

- **Skip agents for trivial work**: typos, one-line fixes, renames, config tweaks. Do them in the main session.
- **Plan first** when a task touches more than ~3 files, adds an entity or migration, or changes an API contract. Show the plan to the user and wait for approval before implementing.
- **Stay in scope**: never ask an agent to work outside its domain. Split cross-domain tasks (e.g. a health endpoint for Docker: `backend-developer` adds the endpoint, `devops-engineer` wires the healthcheck).
- **Run reviewers in parallel**: `code-reviewer` and `security-reviewer` are read-only and independent; launch them in the same turn.
- **Hand off explicitly**: pass the approved plan to the implementer; pass review findings back to the agent that wrote the code. Prompts must be self-contained: goal, relevant files, constraints, expected output.
- **Limit review loops** to two rounds. If critical findings remain, stop and ask the user.
- **Include the graphify rule** (see "graphify" below) in every agent prompt that explores code.
- **No agent commits or merges**. After the workflow, summarize changes and review results; the user decides about commits and merges (see "Commits" and "Branches").

### Security review triggers

Run `security-reviewer` after any change to: endpoints, DTOs, guards or auth, ownership checks, config or env variables, raw or complex database queries, user-supplied links or free text, CORS or HTTP headers, Docker or CI, dependencies.

### Workflows by scenario

**1. Backend feature** (new endpoint, entity, business logic)

1. `planner` → user approves the plan.
2. `backend-developer` implements code, migration and tests.
3. `code-reviewer` + `security-reviewer` in parallel.
4. `backend-developer` fixes findings (max two rounds).
5. `doc-updater` if the API, env variables or architecture changed.

**2. Bug fix**

1. Small and local: `backend-developer` fixes it, starting with a failing test that reproduces the bug.
2. Unclear cause or several modules: `planner` first to locate the cause and plan the fix.
3. `code-reviewer`; `security-reviewer` if the bug is security-related or touches a trigger area.

**3. Schema change or migration**

1. `planner` (data migration, indexes, locking, backward compatibility).
2. `backend-developer` adds a NEW migration and updates entities, DTOs and tests.
3. `code-reviewer` + `security-reviewer` in parallel.
4. `doc-updater` if the data model docs changed.

**4. Docker or CI/CD**

1. `devops-engineer` implements. If it reports a required app change, delegate that to `backend-developer`.
2. `security-reviewer` (secrets, base images, permissions in workflows).
3. `devops-engineer` fixes findings; `doc-updater` if setup or run instructions changed beyond the "Running" section.

**5. Refactoring**

1. Dead code or duplicates: `refactor-cleaner` → `code-reviewer`.
2. Structural refactor (moving modules, changing abstractions): `planner` → `backend-developer` → `code-reviewer`.
3. `doc-updater` if module structure changed.

**6. Dependency changes** (add, upgrade or remove a package)

1. `backend-developer` or `devops-engineer` makes the change, depending on the area.
2. `security-reviewer` (audit, licenses, supply-chain risk).
3. `refactor-cleaner` when the goal is removing unused packages.

**7. Documentation only**

1. `doc-updater`. Use the `readme` skill rules for `README.md`.

**8. Pre-commit check** (user asks "review before commit")

1. `code-reviewer` always; `security-reviewer` in parallel if any trigger area is in the diff.
2. Report findings grouped by severity; fix only what the user approves.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:

- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
