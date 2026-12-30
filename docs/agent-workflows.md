# Agent workflows

Agents live in `.claude/agents/`. The main session orchestrates them: it picks the workflow, passes context between agents and reports results to the user. The short version lives in `CLAUDE.md`.

## Agents at a glance

| Agent                | Role                                                              | Writes files                 |
| -------------------- | ----------------------------------------------------------------- | ---------------------------- |
| `planner`            | Implementation plan before non-trivial work                       | No                           |
| `backend-developer`  | Nest.js code, DTOs, TypeORM, migrations, backend tests            | Yes (`apps/api` only)        |
| `frontend-developer` | React code, TanStack Query, dnd kit, UI kit, frontend tests       | Yes (`apps/web`, `apps/e2e`) |
| `devops-engineer`    | Docker, docker-compose, GitHub Actions                            | Yes (no app code)            |
| `refactor-cleaner`   | Dead code, unused deps, duplicates                                | Yes                          |
| `code-reviewer`      | Quality review of the diff                                        | No                           |
| `security-reviewer`  | Security review of the diff                                       | No                           |
| `fsd-reviewer`       | Feature-Sliced Design rules in `apps/web` (layers, imports, APIs) | No                           |
| `qa-tester`          | Manual testing in a real browser (Playwright MCP), user-triggered | No                           |
| `doc-updater`        | README, `docs/`, API docs; instruction files named in the brief   | Yes (no app code)            |
| `test-runner`        | Runs the full suite and reports the results                       | No                           |
| `neon`               | Production PostgreSQL checks (Neon)                               | No                           |
| `render`             | Production API checks (Render)                                    | No                           |

## General rules

- **The main session never edits files by hand**: it orchestrates. Every change, trivial ones included, goes to the matching subagent with a full brief; review findings go back to it as fix requests.
- **`qa-tester` runs only on the user's decision**: never start it on your own.
- **Plan first** when a task touches more than ~3 files, adds an entity or migration, or changes an API contract. Show the plan to the user and wait for approval before implementing.
- **Stay in scope**: never ask an agent to work outside its domain. Split cross-domain tasks (e.g. a health endpoint for Docker: `backend-developer` adds the endpoint, `devops-engineer` wires the healthcheck).
- **Run reviewers in parallel**: `code-reviewer`, `security-reviewer` and `fsd-reviewer` are read-only and independent; launch them in the same turn. In every workflow, `fsd-reviewer` joins the end-of-PR round when the diff changes slices, public APIs (`index.ts`) or imports in `apps/web`, and only then.
- **Hand off explicitly**: pass the approved plan to the implementer; pass review findings back to the agent that wrote the code. Prompts must be self-contained: goal, relevant files, constraints, expected output.
- **One review round per PR**, at the end of that PR. After the fixes, re-check only the critical and high findings. If any of them remain after that, stop and ask the user. Exception: `security-reviewer` checks migrations and auth changes right after that step, before work goes on; the round at the end does not repeat that unless that code changed since.
- **Final feature PR**: the PR from `feature/<name>` into `main` gets only a short review of how the parts fit together, plus one full suite run by `test-runner`. This replaces the usual round, since the code was already reviewed per step.
- **Tests**: developers run only the tests for the files they touched, plus lint and type check of their app. `test-runner` runs the full suite once before a commit: format check (`pnpm format:check`), lint, type check and all tests of every affected app, including `pnpm --filter @job-tracker/api test:e2e` when `apps/api` changed and `make e2e` when `apps/web` or `apps/e2e` changed. The main session passes its report to the reviewers and sends failures to the developer. The e2e stack is shared by all worktrees, so only one `test-runner` e2e run goes at a time. Its databases only get pending migrations: when the report says the stack may be stale, the main session decides on `make e2e-down` and a rerun.
- **Branches and PR size**: one PR per plan step, and a large feature split between agents uses a `feature/<name>` branch with part branches. Pass the PR base branch to the reviewers. See [git-workflow.md](git-workflow.md#branches) and [its "Pull requests" section](git-workflow.md#pull-requests).
- **Include the graphify rule** (see "graphify" below) in every agent prompt that explores code.
- **Subagents never commit or merge**. The main session commits at plan checkpoints (see `git-workflow.md`). After the workflow, summarize the commits made and the review results; the user decides about pushing and merging.

## Model choice

- Developers (`backend-developer`, `frontend-developer`) and `doc-updater` run on `sonnet` by default, one plan step per agent run.
- The main session passes the `haiku` override at launch only when ALL of these hold:
  - at most 2 files and about 50 changed lines;
  - no migration, auth, ownership check or API contract change;
  - no new logic (only texts, styles, renames, small review fixes).
- When in doubt, use `sonnet`. If a `haiku` run fails the checks on its first try, the next run uses `sonnet`.
- For `doc-updater`, `haiku` also needs the brief to give the exact text or facts. Condensing a doc or deciding what to keep always uses `sonnet`.
- The model is chosen before launch and never switched mid-run. `planner` suggests a model for every plan step; the main session makes the final choice by these rules.
- `test-runner`, `neon` and `render` run on `haiku`. `neon` and `render` are read-only. When a task needs a change, SQL, query-performance analysis or more than one diagnostic pass, they return `ESCALATE: <reason + proposed steps>` and stop. The main session asks the user, and only after an OK relaunches the agent with the `sonnet` override, stating in the brief that the user approved the diagnosis, or quoting the exact approved commands.

## Parallel sessions

- **Start**: when an approved plan or doc marks a group in its "Parallel sessions" table, the main session starts one separate session per step by itself (`start_session`, own worktree, base branch from the plan) as soon as the "Starts after" condition holds. Approving the plan approves these sessions, so it does not ask again. It first checks that the marks still match the code. At most 3 run at once, and unmarked work never gets a session this way. If `start_session` is not available, it runs the steps one after another and tells the user.
- **Brief**: self-contained, with the doc path and step number, goal, branch and base branch, files it may touch, done criteria and report format. It points to the doc and does not paste it, so the doc must be committed on the base branch for the new worktree to have it.
- **Started session**: it is the orchestrator of its step. It follows `CLAUDE.md`, runs its own subagents, tests and review round, and commits to its own branch. It does not start more sessions, push or merge.
- **Report back**: at most 10 lines with status, branch, commits, test result, open critical or high findings, and questions. No diffs, logs or file contents.
- **Small context**: the main session keeps only the step, session, branch and status. It does not poll, read the sessions' transcripts or load their full diffs. It checks a report with `git log` and `git diff --stat`, and sends questions and fixes back to the session that owns the step.
- **e2e takes turns**: the API e2e suite (as `test-runner` runs it) and `make e2e` use the same e2e stack in every worktree. A session reports "ready for e2e" and waits for the main session to give it the turn.

## graphify

The project has a knowledge graph at `graphify-out/` with god nodes, community structure, and cross-file relationships.

- When `graphify-out/graph.json` exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than `GRAPH_REPORT.md` or raw grep output.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation instead of raw source browsing.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

## Security review triggers

Run `security-reviewer` at the end of a PR that changes any of these, and right after the step for migrations and auth changes: endpoints, DTOs, guards or auth, ownership checks, config or env variables, raw or complex database queries, user-supplied links or free text, CORS or HTTP headers, Docker or CI, dependencies. Skip the end-of-PR run when the only trigger is migration or auth code already checked after its step and unchanged since.

## Workflows by scenario

**1. Backend feature** (new endpoint, entity, business logic)

1. `planner` → user approves the plan.
2. `backend-developer` implements code, migration and tests.
3. `security-reviewer` right after a step with a migration or auth change.
4. At the end of the PR: `code-reviewer`, plus `security-reviewer` in parallel if a trigger applies (see "Security review triggers"); `backend-developer` fixes findings (one review round).
5. `doc-updater` if the API, env variables or architecture changed.

**1a. Frontend feature** (page, widget, feature or entity in `apps/web`)

1. `planner` → user approves the plan (skip for a small change inside one slice).
2. `frontend-developer` implements code and tests, following the light Feature-Sliced Design rules in its agent file.
3. `security-reviewer` right after a step with an auth change. At the end of the PR: `code-reviewer` in parallel with `fsd-reviewer` (if slices, public APIs or imports changed), plus `security-reviewer` if a trigger applies (see "Security review triggers").
4. `frontend-developer` fixes findings (one review round).
5. `doc-updater` if routes, frontend architecture or setup changed.
6. `qa-tester` is optional and runs only when the user decides it is needed. Never start it on your own; at the end of the phase you may mention that it is available, then wait for the user. When the user asks for it, start it only when the review is finished with no critical or high findings left, all fixable findings are fixed, and lint, type check, unit and e2e tests pass. It is the most token-heavy agent: run it once per request, never before the review is finished. Skip it for changes with no visible behavior.
7. If `qa-tester` (run at the user's request) finds bugs: `frontend-developer` adds a test that reproduces each bug, then fixes it; `code-reviewer` checks the fix diff only if the fixed bug was critical; `qa-tester` re-checks only the failed scenarios, once. If any still fail, stop and ask the user. The repeatable checks live in the Playwright e2e suite, which runs in CI on every pull request.

If the feature needs an API change, `backend-developer` does it first in its own branch (workflow 1).

**2. Bug fix**

1. Small and local: `backend-developer` or `frontend-developer` fixes it, depending on the area, starting with a failing test that reproduces the bug.
2. Unclear cause or several modules: `planner` first to locate the cause and plan the fix.
3. `security-reviewer` right after a fix with a migration or auth change. At the end of the PR: `code-reviewer`, plus `security-reviewer` if the bug is security-related or a trigger applies (see "Security review triggers").

**3. Schema change or migration**

1. `planner` (data migration, indexes, locking, backward compatibility).
2. `backend-developer` adds a NEW migration and updates entities, DTOs and tests.
3. `security-reviewer` right after the migration step.
4. At the end of the PR: `code-reviewer` (+ `security-reviewer` if that code changed since step 3 or another trigger area is touched).
5. `doc-updater` if the data model docs changed.

**4. Docker or CI/CD**

1. `devops-engineer` implements. If it reports a required app change, delegate that to `backend-developer`.
2. At the end of the PR: `security-reviewer` (secrets, base images, permissions in workflows).
3. `devops-engineer` fixes findings; `doc-updater` if setup or run instructions changed beyond the "Getting started" section of the README.

**5. Refactoring**

1. Dead code or duplicates: `refactor-cleaner` → `code-reviewer` (at the end of the PR).
2. Structural refactor (moving modules, changing abstractions): `planner` → `backend-developer` or `frontend-developer` → `code-reviewer` (+ `fsd-reviewer` if slices, public APIs or imports in `apps/web` changed) at the end of the PR.
3. `doc-updater` if module structure changed.

**6. Dependency changes** (add, upgrade or remove a package)

1. `backend-developer`, `frontend-developer` or `devops-engineer` makes the change, depending on the area.
2. At the end of the PR: `security-reviewer` (audit, licenses, supply-chain risk).
3. `refactor-cleaner` when the goal is removing unused packages.

**7. Documentation only**

1. `doc-updater`. Use the `readme` skill rules for `README.md`.
2. It edits instruction files (`CLAUDE.md`, workflow docs, agents, skills) only when the brief names them, and a doc over 150 lines needs the user's OK.

**8. Pre-commit check** (user asks "review before commit")

1. `code-reviewer` always; in parallel `security-reviewer` if any trigger area is in the diff, and `fsd-reviewer` if the diff changes slices, public APIs or imports in `apps/web`.
2. Report findings grouped by severity; fix only what the user approves.

**9. Production checks (Neon, Render)**

1. `neon` (database, branches, roles) or `render` (service, deploys, logs, `render.yaml` validation) checks read-only and reports.
2. On `ESCALATE`, the main session shows the reason and the proposed steps to the user. After an OK it relaunches the agent on `sonnet` and states the approval in the brief: the diagnosis or the exact commands.
3. File changes go to the usual agents (`devops-engineer` for `render.yaml` and CI, `backend-developer` for migrations); migrations and deploys run only through CI.

The `ask` rules in `.claude/settings.json` prompt before the commands that change something or print secrets. They match command text and file paths, so both the `ask` and `deny` rules are a safety net, not a security boundary. The `deny` rules also block reading the CLI login files in `~/.config/neon` and `~/.render`.

The `ask` rules also prompt before `git push`, `merge`, `pull`, `rebase`, creating or deleting a tag, `gh pr merge`, `gh release create`, `git commit --no-verify`, `-n` or `--amend`, and `git reset --hard`. The `git -C <dir>` forms of these git commands are covered; aliases, scripts and other flag orders still slip past.

## Stop hook

`.claude/hooks/stop-check.mjs` runs when the session is about to stop. It runs lint and type check, but no tests or format check, for the apps with uncommitted code or config changes; committed code is not checked. A lint or type error sends the output back to the session, once per state of the changes. A timeout or a tooling failure (turbo or pnpm missing, broken config) is reported without blocking. It never installs dependencies.

It stays silent when there is nothing to check, `node_modules` is missing, agent, monitor or workflow work is running (background shells such as a dev server do not count), the session is in plan mode, or the same state was already checked.
