# Plan: readable notes (bold labels and bullet lists)

> - **Status:** awaiting the user's approval. Do not start any step before it.
> - **Size:** 2 pull requests, 5 steps (one commit each), about 20 files. No migration, new dependency or environment variable.
> - **Base:** `main` with vacancy autofill merged (`ddb042e`). Context: [vacancy-autofill.md](./vacancy-autofill.md), [vacancy-extraction.md](../../apps/api/docs/vacancy-extraction.md).

## Before starting

- Read `CLAUDE.md`, `docs/git-workflow.md` and `docs/agent-workflows.md`.
- The main session edits no files. `frontend-developer` and `backend-developer` write the code, tests and docs of their app; the main session checks and commits. Approving this plan approves its commits.
- Never push, merge, rebase or tag unless the user asks. Never start `qa-tester` on your own.
- If `graphify-out/graph.json` exists, run `graphify query "<question>"` before the first grep or source read, and `graphify update .` after code changes. Put this in every subagent prompt.
- Never read, print or ask for `LLM_API_KEY`, and never open `.env` files. The eval costs money: the user runs it, or explicitly approves each run.
- Never weaken or skip a test. Assertions that change on purpose are named below.

## Overview

Autofill returns notes as one dense paragraph, and the detail page shows notes as plain text. The model will write a minimal markdown subset, and the detail page will render that subset. Everything outside it stays literal text.

**Agreed subset:** `**bold**` for labels, `- ` bullets and line breaks. No headings, links, images, tables, HTML or code. Numbers, dates and currencies stay exactly as on the page. Facts the page does not state are not mentioned.

**Agreed target shape** (from a real ad, 643 characters here):

```text
**Locations:** Mikkeli, Espoo, Oulu
**Employment:** Full-time, permanent
**Published:** 28.12.2026 · **Deadline:** 6.1.2027

**Requirements**
- Suitable lower or higher university degree in computer science ... or equivalent work experience
- At least three years of Java development, backend and enterprise software development, and code reviews
- QA knowledge
- Valid right to work in Finland

**Tech:** Java, Quarkus, Apache Kafka, PostgreSQL, REST APIs
**Advantage:** CI/CD, Docker, Kubernetes, Python

**Tasks**
- Designing, developing and maintaining backend services

**Offer:** training, career support, comprehensive employee benefits
```

## Open questions (for the user)

1. **Notes length.** "Nothing is dropped" conflicts with any cap on a very long ad. Recommended: ask the model for at most 1,200 characters (now 800) and keep the hard cut at 1,500. Facts come first and tasks last, so a cut loses the least important part. Output tokens rise slightly.
2. **Raw markers in the create form.** The Notes textarea and the "On the page:" suggestion will show `**` and `- ` as typed. Recommended: accept this, with no toolbar or preview. Formatting appears on the detail page after saving.
3. **Textarea height.** The create form's Notes field has 4 rows, but structured notes run to about 15 lines. Recommended: leave it, since the field can be resized. The alternative is `rows={8}`, a small separate change.

If there is no other answer, approving the plan accepts all three recommendations.

## Current state

- **Prompt** (`apps/api/src/vacancy-extraction/extractor/vacancy-prompt.builder.ts`): asks for "plain text", at most 800 characters and "no markdown". Its example is one paragraph.
- **Cleaner** (`extractor/draft-cleaner.ts`):
  - Keeps line breaks, `**` and `- `. Removes indentation after a line break, collapses 3 or more breaks to 2, and removes HTML and links.
  - `[x](https://evil)` becomes `x`. A bare domain such as `evil.example` stays as text.
  - Problems: the bare-link rule also eats a closing `**`, so `**Site: www.a.fi** x` becomes `**Site: x`. A bullet holding only a link becomes a lone `-`. A cut at 1,500 can leave an unpaired `**`.
- **Limits:** `maxOutputTokens` 1,024. Saved notes allow 10,000 characters in the API, database and web. `MULTI_LINE_TEXT_PATTERN` already allows line breaks and all markers.
- **Web:** saved notes are displayed only in `NotesCard` (`apps/web/src/pages/application-detail/ui`), as one `<p>` with `pre-wrap`. They are edited in `NotesEditor` and the form's `NotesField`; `AutofillSuggestion` offers the found value. Board cards have no notes. A recruiter contact's own note is a different field and stays plain text.

## Design

### Web: a small own parser, no library

| Option                   | Facts from `pnpm view`                                   | Verdict    |
| ------------------------ | -------------------------------------------------------- | ---------- |
| Own parser               | About 60 lines, no dependency                            | **Chosen** |
| `react-markdown` 10.1.0  | MIT, 11 direct dependencies, 53 kB unpacked without them | Rejected   |
| `markdown-to-jsx` 9.12.1 | MIT, no dependencies, 4.2 MB unpacked                    | Rejected   |

Standard markdown joins single line breaks and consumes characters of syntax we must show literally: `[x](y)`, `* `, `1.`, `#`, backslashes and entities. A library would need a plugin and switches to turn most of it off, and would add attack surface. Two rules are cheaper to own.

**Parser:** `apps/web/src/pages/application-detail/model/notes-format.ts` (new). A pure `parseNotes(notes)` returns blocks:

- `{ kind: 'text', spans }` or `{ kind: 'list', items }`, where each item is a list of spans and a span is `{ text, bold }`.
- Split lines on `\r\n`, `\r` or `\n`. A line that matches `/^- (?=\S)/` is a list item, and neighbouring items form one list. All other lines, blank ones included, join into text blocks with `\n`.
- Bold uses one linear pattern, which stays inside one line:
  `/(?<![^\s(])\*\*(?=[\p{L}\p{N}])([^*\n]*[^*\s])\*\*(?![\p{L}\p{N}*])/gu`
- **No-loss rule:** writing the blocks back with their markers gives the original text, with line endings normalised to `\n`.

The user's own text stays literal in these cases: `* item`, an indented `  - x`, a lone `-`, `---`, `2 ** 3 ** 4`, `src/**/test/**/x`, `**/test/**`, `**kwargs, **options`, an unpaired `**`. Accepted: a line such as `- 5 degrees` becomes a bullet.

**Component:** `ui/FormattedNotes.tsx` and `FormattedNotes.module.css` (new), used by `NotesCard`.

- Text block: `<p>` with `white-space: pre-wrap`. Append one `\n` to its content: browsers collapse the last line break, so without it a blank line next to a list disappears.
- List: real `<ul>` and `<li>` with disc markers, zero margin and a small left padding. Bold: `<strong>`. `**Requirements**` is not a heading element.
- Keep the 680 px maximum width and `overflow-wrap: anywhere`. Use theme tokens only.
- React elements only: no `dangerouslySetInnerHTML`, no `<a>`, no URL detection. The CSP in `apps/web/vercel.json` does not change.

**FSD:** only the detail page renders notes, so the code stays in that page slice. Move it to `entities/application` when a second page needs it.

**Editing and suggestion:** no change. The textarea and suggestion show exactly what will be saved, and a formatted suggestion next to a raw textarea would look like a difference in content.

### API: new prompt, small cleaner fix

**Prompt.** Keep all current rules on untrusted data, grounding, exact numbers and missing facts. Replace the plain-text and no-markdown rules with these; the eval may lead to rewording:

```text
- notes: written in English, at most 1200 characters, as short labelled lines. Start a line with a bold label and a colon, for example "**Location:** Helsinki, hybrid". Use "- " bullets only for lists of requirements and tasks, under a bold label on its own line.
- notes: order: location and work mode, employment type, salary, dates, requirements, tech stack, advantages, tasks, offer. Write a label only when the page states its fact. Leave out every other label.
- notes: bold only the labels, never the values. No headings, numbered lists, nested lists, tables, code, links, URLs or HTML.
```

- Take the language and length from the existing constants, not from literals.
- Rewrite the example reply in the same shape. It must be valid JSON, so write `\\n` in the TypeScript string to put `\n` in the prompt. A real line break inside a JSON string makes `JSON.parse` fail, which costs a paid retry.

**Limits.** `promptNotesLength` goes from 800 to 1,200. `maxNotesLength` (1,500) and `maxOutputTokens` (1,024) stay: 1,500 characters of English should fit well within that budget. Check this in the eval.

**Cleaner.**

- Make the bare-link rule stop before `**`: `(?:(?!\*\*)[^\s)\]}>])*` in place of `[^\s)\]}>]*`.
- After the cut, tidy each line with `split('**')`, without a regular expression:
  - drop an unpaired last marker;
  - drop a pair with nothing inside;
  - move spaces inside a pair to the outside (`**Site: **` becomes `**Site:** `);
  - remove a line that is only `-`.
- Then collapse blank lines and trim again. Empty text is `null`. The result is never longer than before.
- Do not convert `* ` or `•` bullets now. Add it only if the eval shows that the model writes them.

**Contract.** The response shape is unchanged. Only the description of `notes` in `dto/vacancy-extraction-response.dto.ts` changes, from plain text to text with `**label**` and `- ` markers, with an example.

### Order

The web PR goes first. Vercel deploys web on its own, and either order works: new web shows old notes as before, and old web shows the new markers as readable raw text. Stored notes are not migrated.

## Steps

### PR 1: `feature/web-notes-formatting` (from `main`)

1. **Render the subset on the detail page** (`frontend-developer`)
   - Files: `model/notes-format.ts` and its test (new), `ui/FormattedNotes.tsx` and its CSS (new), `ui/NotesCard.tsx`, `NotesCard.module.css`, `NotesCard.test.tsx`, `apps/web/docs/mvp-plan.md` (18.6: the card and test notes).
   - Update the "plain text" comments in `NotesCard.tsx` and its CSS. Existing tests must pass without changed assertions, including those that show `<b>` and `<a>` literally.
   - Risk: Low
   - Commit: `feat(web): show notes with bold labels and lists`
2. **Check it in a real browser** (`frontend-developer`)
   - Files: `apps/e2e/specs/application-detail.spec.ts`, `apps/e2e/docs/e2e.md`.
   - One test on desktop and mobile. Create an application with formatted notes and a long word. The page shows list items without markers and does not scroll sideways, and Edit notes shows the raw text.
   - Depends on: 1. Risk: Low
   - Commit: `test(e2e): cover formatted notes`

Reviewers in parallel: `code-reviewer`, `fsd-reviewer`, `security-reviewer` (free text).

### PR 2: `feature/api-structured-notes` (from `main`)

3. **Measure the format in the eval** (`backend-developer`)
   - Files in `apps/api/evals/`: `scoring/sample-scorer.ts`, `scoring/model-report.builder.ts`, their specs, `interfaces/sample-score.interface.ts`, `interfaces/model-report.interface.ts`, `report/report-printer.ts`, `samples/synthetic-sample-set.ts`.
   - Report two numbers from the raw notes, not gated:
     - runs with a format problem: a heading, a `*` or `•` bullet, a numbered list, a table, code, or an unpaired `**`;
     - runs with at least one bold label.
   - Add one invented sample, `structured-ad`, with requirements, tasks, a publish date and a deadline. Put both dates in `mustKeepInNotes`.
   - Print the length limit from `EVAL_PROMPT_NOTES_LENGTH` instead of the hard-coded "800".
   - Existing gates stay. The must-keep check is an exact match, so it also catches bold inside a value.
   - Risk: Low
   - Commit: `test(api): report the notes format in the eval`

   **Checkpoint: baseline eval at this commit** (see "Eval runs").

4. **Keep markers paired after cleaning** (`backend-developer`)
   - Files: `extractor/draft-cleaner.ts` and its spec.
   - Depends on: none. Risk: Medium (security-relevant regular expression)
   - Commit: `fix(api): keep bold markers paired in cleaned notes`
5. **Ask for structured notes** (`backend-developer`)
   - Files: `extractor/vacancy-prompt.builder.ts` and its spec, `vacancy-extraction.constants.ts`, `dto/vacancy-extraction-response.dto.ts`, `evals/eval-gate.constants.ts` (800 to 1,200), `apps/api/docs/vacancy-extraction.md` (response example, format, limits, cleaning, eval report), `docs/plans/vacancy-autofill.md` (one line at each of the two "plain text" rules pointing to this plan).
   - Changed on purpose: the spec assertion `plain text in English, at most 800 characters`. Say so in the commit body.
   - Depends on: 3 and 4. Risk: Medium (model behavior)
   - Commit: `feat(api): write vacancy notes as labelled lines`

   **Checkpoint: eval after the change.** Tune the prompt for at most two rounds, each a new `fix(api): ...` commit and an approved run. Then stop and ask the user.

Reviewers in parallel: `code-reviewer`, `security-reviewer` (prompt, link removal, DTO text).

## Eval runs

- The user runs `pnpm --filter @job-tracker/api eval:vacancies` as described in `vacancy-extraction.md`, with the production model and the same `LLM_EXTRA_BODY`, once at step 3 and once at step 5.
- Use the same samples both times. With the new sample there are 19 synthetic pages with 2 runs each, so about 38 extractions per model and run, plus retries and any saved real pages. `LLM_EVAL_SAMPLES` allows a cheaper check while tuning.
- Accept when:
  - the gate passes and must-keep facts are no worse than the baseline;
  - no draft has a link and no injection is obeyed;
  - mentions of missing facts and runs with a retry do not rise;
  - format problems appear in at most 10% of runs with notes, and time stays well below 35 s;
  - the user has read the printed notes and likes them.
- Without a baseline and an after-run, do not call step 5 finished.

## Testing

- **Web unit** (`notes-format.test.ts`): the target text; every literal case above; blank lines before, between and after lists; `\r\n`; bold inside a bullet; `[x](https://evil)` and `evil.example` as text; the no-loss rule against literal inputs; 10,000 characters of repeated `**a ` and of `*`.
- **Web component** (`NotesCard.test.tsx`): items found by role `listitem`; `<strong>` labels; no link for markdown links, URLs and HTML; the editor opens with the raw markers. The optimistic save and rollback do not change and keep their tests.
- **API unit** (cleaner): the target text unchanged; a link inside bold; a link-only bullet; a markdown link inside bold; a cut inside a bold label; an empty pair; `**A:** **B:**` unchanged; at most 1,500 characters; a fast result on 20,000 characters of `**`. All current link and HTML tests stay unchanged.
- **API unit** (prompt): the length, the bold and bullet rules, and an example reply that parses as JSON with line breaks in `notes`.
- **API e2e:** no new cases, because the endpoint, ownership and contract do not change. Run the existing suite.

## Risks and mitigations

- **The model bolds values or invents empty labels.** Prompt rule, exact must-keep check, missing-fact check, reading by hand.
- **Weaker link removal after the regex change.** Current tests stay as they are, new cases are added, `security-reviewer` checks it. The web renderer never creates links, so nothing becomes clickable even if cleaning misses something.
- **The user's own text changes look.** The strict bold rule and the no-loss test; editing always shows the raw text.
- **A longer answer is slower.** Compare average and maximum time in both eval runs.

## Not in this plan

A markdown toolbar or preview, more syntax, formatting of recruiter contact notes, conversion of old notes, a formatted suggestion block.

## Done when

- [ ] The target text shows bold labels and bullets on desktop and mobile, in light and dark themes
- [ ] Old and hand-typed notes stay readable, and no characters outside the subset are lost
- [ ] No link, HTML or markdown link in notes becomes clickable
- [ ] The eval was compared before and after, and the user accepted the notes
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and both e2e suites pass
- [ ] Every reviewer approves, and the docs named above are updated

## Not verified

- The bundle size, known vulnerabilities and adoption of the two libraries. How `react-markdown` treats disallowed syntax is from general knowledge.
- How the production model follows the new prompt, and its real token count and time. I ran no eval.
- That 1,500 characters fit 1,024 output tokens with the production model's tokenizer. This is an estimate.
- Browser support for the lookbehind in the bold pattern against the web build target. The implementer should check it.
- The trailing line break behavior of `pre-wrap` in a real browser. Check it visually in step 1.
- Whether the design artifact shows formatted notes; I did not open it. `frontend-developer` must ask if it conflicts with this plan.
- I ran the bold pattern and a simplified copy of the cleaner rules in Node on the cases listed above. I did not run the project's test suites.
