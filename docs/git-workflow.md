# Git workflow

Rules for commits and branches in Job Tracker. The short version lives in `CLAUDE.md`.

## Commits

### Checkpoint commits

Commit during a workflow at checkpoints, so a branch tells the story in small steps instead of one large commit at the end.

- Only the main session commits. Subagents never run `git commit`; they report the changed files and a proposed commit message.
- Checkpoints come from the approved plan: the `planner` lists one commit per step. Approving the plan approves these commits.
- Commit a checkpoint only when all of these hold:
  - lint, type check and tests for the affected app pass;
  - the change is one complete logical step, with its code, tests and docs;
  - files are staged explicitly by path (never `git add -A` or `git add .`);
  - the diff has no secrets, `.env` files, debug code or placeholder TODOs.
- If a check fails, do not commit. Fix it or report it to the user.
- Commit right after a step passes its checks. Review fixes go in new commits (`fix(...)`, `refactor(...)`); never amend or squash them into earlier ones.
- Commit only to the current working branch, never to `main`.
- Outside a planned workflow (ad-hoc edits in the main session), commit only when the user asks.

### Rules for every commit

- Never push, amend, squash, rebase or rewrite history unless the user explicitly asks.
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
  - `fix/position-recalculation`
  - `docs/api-error-format`
  - `refactor/...`, `test/...`, `chore/...`
- If work starts while on `main`, create the branch first, before any changes.
- Never merge, rebase onto `main`, or delete a branch on your own initiative. Merging happens only when the user explicitly decides and asks for it.
