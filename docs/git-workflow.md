# Git workflow

Rules for commits, branches and versions in Job Tracker. The short version lives in `CLAUDE.md`.

## Commits

### Checkpoint commits

Commit during a workflow at checkpoints, so a branch tells the story in small steps instead of one large commit at the end.

- Only the main session commits. Subagents never run `git commit`; they report the changed files and a proposed commit message. A session started for a parallel step is the main session of its own branch (see [Parallel sessions](agent-workflows.md#parallel-sessions)).
- Checkpoints come from the approved plan: the `planner` lists one commit per step. Approving the plan approves these commits.
- Commit a checkpoint only when all of these hold:
  - the full suite passes, run once by `test-runner`: format check, lint, type check and all tests of every affected app (see "General rules" in [agent-workflows.md](agent-workflows.md));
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

### Guard against commits to `main`

`.husky/pre-commit` refuses a commit while `main` is checked out. It is a local safety net only:

- `--no-verify` and `HUSKY=0` skip it.
- Fast-forward merge, cherry-pick, rebase and reset move `main` without running `pre-commit`.
- A direct push and `gh pr merge` are not covered.
- A worktree whose `core.hooksPath` points to the main checkout's `.husky/_` runs that checkout's hook, so the guard applies there only after the main checkout is updated.
- A worktree with the relative `.husky/_` path needs `pnpm install` before any hook runs.

## Branches

- `main` holds only merged, working code. Never commit directly to `main`.
- Do each feature, fix or other change in its own branch created from an up-to-date `main`, except the part branches of a large feature (below) and a branch for a blocked step (see "Pull requests"). One branch per logical change.
- Name branches `type/short-kebab-description`, matching the commit types (`feature/` stands for `feat`):
  - `feature/authentication`, `feature/kanban-board`
  - `fix/position-recalculation`
  - `docs/api-error-format`
  - `refactor/...`, `test/...`, `chore/...`
- When a large feature is split between agents on separate branches:
  - the main feature branch is `feature/<name>`, created from an up-to-date `main`;
  - the part branches are `feature/<name>-api`, `feature/<name>-web` and so on, created from an up-to-date `feature/<name>`. Not `feature/<name>/api`: git cannot hold both refs;
  - a part with several plan steps uses one branch per step, with a descriptive suffix: `feature/<name>-api-<step>`;
  - every part PR goes into `feature/<name>`. The user reviews and merges them; then `feature/<name>` goes into `main` by the user's decision.
- If work starts while on `main`, create the branch first, before any changes.
- Never merge, rebase onto `main`, or delete a branch on your own initiative. Merging happens only when the user explicitly decides and asks for it.

## Pull requests

- One PR per plan step, so a feature part with several steps gets several PRs.
- A step that depends on an earlier one waits until the earlier PR is merged. Branch from the earlier step's branch only when waiting really blocks the work.
- Split a step that is likely to exceed either about 15 files or about 400 changed lines, tests not counted.

## Versions and releases

- Use one SemVer tag for the whole repo: `vMAJOR.MINOR.PATCH`, for example `v1.2.0`. No separate api or web tags, since both apps ship together from `main`.
- Tags mark releases for history and GitHub Releases. They do not trigger a deploy; every push to `main` does.
- The first tag is `v1.0.0` if the user considers the MVP complete, otherwise `v0.1.0`. The user decides.
- Tag a meaningful set of changes, not every PR.
- Do not bump `version` in the `package.json` files: the packages are not published, and the tag is the source of truth.

### Choosing the next version

Look at all commits since the last tag (`git log <last-tag>..origin/main --no-merges --oneline`). The highest matching bump wins, and the lower parts reset to 0.

| Bump       | When                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| Major      | A large product milestone, or a breaking change for users or external API clients. Only when the user decides. |
| Minor      | At least one user-visible `feat`.                                                                              |
| Patch      | Otherwise, at least one `fix`, or a `refactor` or other change that affects the running app.                   |
| No release | Only `docs`, `test`, or `chore` with no effect on the running app.                                             |

An API contract change shipped together with the matching web change is not major by itself.

### Creating a release

- Only the main session tags, and only when the user explicitly asks. Propose the version with a one-line reason, wait for approval, then create and push the tag and the release.
- Tag only a commit on an up-to-date `origin/main` with green CI.
- Use annotated tags only.
- Never move, reuse or delete a pushed tag. Fix a bad release with a new patch version.

```bash
git fetch origin --tags
git tag -a v1.2.0 -m "v1.2.0: <short summary>" origin/main
git push origin v1.2.0
gh release create v1.2.0 --verify-tag --generate-notes
```
