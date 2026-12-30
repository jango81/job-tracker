# Job Tracker

Web app for organizing a job search: applications move across a kanban board through hiring stages. Each application stores company, vacancy link, notes, recruiter contacts and the next-step date. Portfolio project and first feature of a larger job-search helper; code quality, tests and a clear README matter as much as features.

## Stack

- **Backend (`apps/api`):** Nest.js, PostgreSQL, TypeORM, Redis, OpenAPI
- **Frontend (`apps/web`):** React, TypeScript, Vite, TanStack Query, dnd kit, light Feature-Sliced Design
- **Testing:** Vitest, React Testing Library, Playwright (e2e, `apps/e2e`)

## Rules

1. **English only** in code, comments, docs, commit messages, error messages and UI texts.
2. **TypeScript strict mode**; no `any` without a comment explaining why.
3. **Never weaken, skip or delete a test to get a green build.** Change a test only when the protected behavior changed on purpose; otherwise fix the code.
4. **Ownership and consistency:** every endpoint checks that the application belongs to the authenticated user; moving a card updates status, `position` and StatusHistory in one transaction; the frontend updates optimistically and rolls back on API errors.
5. **Git:** never commit to `main`; one branch per change (`type/short-kebab-description`); Conventional Commits; stage files by path; never push, amend, squash, rebase or merge unless the user explicitly asks. Details: `docs/git-workflow.md`.
6. **Agents:** plan first (via `planner`, wait for approval) when a task touches more than ~3 files, adds an entity or migration, or changes an API contract. **The main session never edits files by hand:** it leads the subagents, gives them tasks and fix requests with a full brief, checks their results and commits. Every code, test, doc or config change, review fixes included, goes through the matching subagent (`backend-developer`, `frontend-developer`, `doc-updater`, `devops-engineer`, …). Subagents never commit; the main session does, at plan checkpoints. One review round per PR, at its end, then re-check only critical and high findings and ask the user if any remain; `security-reviewer` also checks migrations and auth changes right after that step. Developers run tests for touched files; `test-runner` runs the full suite once before a commit. `test-runner`, `neon` and `render` run on `haiku`; `neon` and `render` are read-only, and any change or `sonnet` run needs the user's OK. `qa-tester` runs only when the user decides; never start it on your own, not even at the end of a frontend phase. Developers run on `sonnet`; `haiku` only for small changes with no new logic. Plans mark the steps that can run in parallel sessions; the main session starts those sessions on its own and keeps only their short reports. Details: `docs/agent-workflows.md`.
7. **graphify:** when `graphify-out/graph.json` exists, run `graphify query "<question>"` before the first grep or source read, and put this rule in every exploring subagent prompt. After modifying code, run `graphify update .`.
8. **Versions:** one SemVer tag `vX.Y.Z` for the whole repo, never separate api/web tags; derive the bump from the commits since the last tag (`feat` = minor, `fix` = patch, major only by the user's decision). Never create or push a tag or release unless the user explicitly asks, and do not bump `version` in `package.json`. Details: `docs/git-workflow.md`.

## Key Files

- [docs/git-workflow.md](docs/git-workflow.md): commit checkpoints, commit format, branch naming, version tags and releases
- [docs/agent-workflows.md](docs/agent-workflows.md): agent roles, workflows by scenario, security review triggers
- [docs/data-model.md](docs/data-model.md): database schema
- [docs/authentication-flow.md](docs/authentication-flow.md): auth and token refresh
- [docs/position-algorithm.md](docs/position-algorithm.md): card `position` recalculation
- [docs/web-ui-kit.md](docs/web-ui-kit.md): frontend UI kit
- [docs/deployment.md](docs/deployment.md): production setup, deploy pipeline, secrets, rollback, troubleshooting
- [apps/api/docs/mvp-plan.md](apps/api/docs/mvp-plan.md): backend MVP plan (phases 0–12)
- [apps/web/docs/mvp-plan.md](apps/web/docs/mvp-plan.md): frontend MVP plan (phases 11–20)
- [apps/e2e/docs/e2e.md](apps/e2e/docs/e2e.md): web e2e suite (Playwright stack, fixtures, rate-limit budget)
- [README.md](README.md): setup, running, testing
- `.claude/agents/`: agent definitions; `.claude/skills/`: backend/frontend patterns, testing, security, logging, readme rules
