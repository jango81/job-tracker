---
name: readme
description: Rules for writing and updating the root README.md of Job Tracker - the exact list of sections it must contain and what must NOT be in it. Use whenever creating, editing, reviewing or shortening README.md, when asked to document the project, setup, running or testing instructions, or when a feature changes something the README describes (stack, commands, env variables, API docs link), even if the user does not say "readme".
---

# README

The README is the front door of the repository. A reader (a recruiter, a reviewer, a new developer) should understand what the project is and get it running in a few minutes. Anything that does not serve that goal makes the page longer and harder to trust, so the README contains the sections below and nothing else.

Everything is written in English only (see CLAUDE.md). Facts come from the code, `package.json` scripts, `.env.example` and the Docker files, never from memory. A command that does not work is worse than a missing one.

## Required content

Use these sections, in this order. Skip a section only when it does not exist yet (for example, no screenshots before the UI is built).

1. **Title and one-line description.** What the app is, in one sentence. Right after it, without a heading, comes the live demo link with a short note that the free server sleeps and the first load can take up to a minute.
2. **Overview.** Two to four sentences: the problem (a job search gets messy) and the solution (applications move across a kanban board through hiring stages; each stores company, vacancy link, notes, recruiter contacts and the next step date). Optionally one line that this is the first feature of a larger job-search helper.
3. **Features.** A short bullet list of the main features that exist in code (for example, drag and drop between columns, overdue and upcoming next step highlighting) and the ownership and consistency behaviors of rule 4 in CLAUDE.md (per-user data isolation, optimistic updates with rollback).
4. **Tech stack.** A compact list grouped by backend, frontend and testing.
5. **Getting started.**
   - Prerequisites (Node, pnpm, Docker, with versions if the project pins them)
   - Install, configure `.env` from `.env.example`, start the database and Redis, run migrations, start the apps
   - The URLs where the web app and the API docs (OpenAPI) are served
6. **Scripts.** The commands a developer uses daily (dev, build, lint, test), taken from `package.json`.
7. **Testing.** How to run backend and frontend tests and what each level covers, in a few lines.
8. **Project structure.** A short tree of the top-level layout (`apps/api`, `apps/web`, `apps/e2e`, `docs`) with one line per entry.
9. **Documentation.** Links to deeper docs that already exist: the codemaps in `docs/`, `apps/api/docs/errors.md`, the OpenAPI page. Link, do not copy.
10. **License**, only if a LICENSE file exists.

## Emojis

Use one fitting emoji at the start of the title, of each heading, and of each bullet in Features and Tech stack. The demo link and its note may have one each. Use none inside sentences, tables, code blocks or other lists.

An emoji in a heading changes its GitHub anchor (`## 🚀 Getting started` becomes `#-getting-started`). Avoid emojis with a variation selector (U+FE0F) in headings, because it stays in the anchor, and update links to a section when its heading changes.

## What must NOT be in the README

Keep the page free of anything outside the list above. Specifically, leave out:

- Content duplicated from other docs (error codes, API endpoint lists, codemaps, architecture details). Link to them instead; a copy goes stale.
- Marketing filler, hype, emojis outside the places listed above, badge walls, and "why this is awesome" text.
- Roadmaps, TODO lists, and planned features beyond one optional line about the larger service. Unbuilt things are not documented as features.
- Code conventions, commit rules and agent or AI-tooling instructions (that is CLAUDE.md), including graphify and Claude Code setup.
- Long code listings, full config files, full env variable dumps, and the full dependency list. Show only the commands needed to run the project; point to `.env.example` for variables.
- Changelogs, release notes and history of decisions.
- Personal information, secrets, real credentials or machine-specific paths.
- Placeholder text such as "Lorem ipsum", "TBD" or empty sections.
- Per-package details that belong in `apps/*/README.md`.

When unsure whether something belongs, ask: does it help someone understand or run the project in their first few minutes? If not, drop it or link to where it lives.

## Before finishing

- Every command exists in `package.json` or the Docker files, and safe ones were actually run.
- Every file path and link resolves.
- Every section is in the required list, and no section is on the "must not" list.
- The README fits on a few screens, at most 150 lines; if it keeps growing, move detail into `docs/` and link it.
