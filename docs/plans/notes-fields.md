# Plan: notes built from fields

> - **Status:** approved by the user on 2026-12-29, with the `other` field and the current API pull request merged first.
> - **Size:** 2 pull requests, 4 steps (one commit each), about 30 files. One new field in the API response, `notesShortened`. No migration, new dependency or environment variable.
> - **Base:** `feature/api-structured-notes` at `c20a138`, or `main` once that branch is merged. Context: `docs/plans/notes-formatting.md` and [vacancy-extraction.md](../../apps/api/docs/vacancy-extraction.md).

## Goal

The model fills named fields with translated facts. Our code builds the `notes` text from them, so labels, order and blank lines are always the same.

Why: in the fifth eval the translation worked, but 4 of the 17 printed notes had no blank line before a list. The model also names labels freely ("Dates", "Published", "Start date") and sometimes repeats a technology. More prompt rules did not fix this reliably.

When something does not fit into the notes, the user is told so (decided by the user). Today a long text is cut without a word.

Not changed: `notes` in the response stays one string, and so do stored notes, the detail page, quotas, and the `company` and `role` rules.

## Decisions of the user

1. **A field for the rest.** Facts that fit no field would be lost. Recommended: a list `other`, shown last as `**Other:**`.
2. **Order of work.** Recommended: merge the current API pull request first, because it already works and translates, then do this in its own branch.

The user accepted both recommendations.

## The model's answer

```json
{
  "isVacancy": true,
  "company": "Pohjola Ohjelmisto Oy",
  "role": "Ohjelmistokehittäjä",
  "notes": {
    "status": null,
    "location": "Tampere office, partly remote",
    "employment": "Permanent, full-time",
    "salary": null,
    "published": null,
    "deadline": "30.4.2027",
    "startDate": null,
    "requirements": ["Experience with REST APIs"],
    "tech": ["Java", "Kotlin"],
    "advantages": [],
    "tasks": ["Developing backend services"],
    "offer": ["Flexible working hours"],
    "other": []
  }
}
```

| Field          | Type         | Holds                                                                | Shown as                       |
| -------------- | ------------ | -------------------------------------------------------------------- | ------------------------------ |
| `status`       | text or null | Only that the job is closed, filled or expired                       | `**Status:** …`                |
| `location`     | text or null | Place and work mode, remote work included                            | `**Location:** …`              |
| `employment`   | text or null | Type, contract length, shifts                                        | `**Employment:** …`            |
| `salary`       | text or null | Pay, exactly as on the page                                          | `**Salary:** …`                |
| `published`    | text or null | Publish date, exactly as on the page                                 | `**Published:** …`             |
| `deadline`     | text or null | Last day to apply, exactly as on the page                            | `**Deadline:** …`              |
| `startDate`    | text or null | Start of the job, also "flexible"                                    | `**Start date:** …`            |
| `requirements` | list         | Required skills and experience                                       | `**Requirements**` and bullets |
| `tech`         | list         | Technologies the page names                                          | `**Tech:** a, b`               |
| `advantages`   | list         | What the page calls a plus or nice to have                           | `**Advantages:** a, b`         |
| `tasks`        | list         | What the person will do                                              | `**Tasks**` and bullets        |
| `offer`        | list         | What the employer gives; not pay, the start date or how a team works | `**Offer:** a, b`              |
| `other`        | list         | Another useful fact that fits no field above                         | `**Other:** a, b`              |

`notes` is `null` when the page gives no facts or is not a vacancy.

## Design

**Reading the answer** (`ExtractionAnswerReader`). A small slip must not cost a paid retry:

- a missing field, `null` or a blank text means "no fact";
- one text in a list field becomes a list of one; a list of texts in a text field is joined with `; `;
- any other type, such as a number, makes the answer invalid and is retried once, as today. A number is not accepted, because `4.027` would lose its format.

**Cleaning.** Every value is untrusted and is cleaned on its own, before the text is built:

- Current rules stay: control, bidi and zero-width characters, HTML, links, full-width characters.
- A value becomes one line. `**` becomes a space, and a leading `- `, `* ` or `•` is removed, so a value cannot add a label or a bullet.
- Values hold no markers after that, so the link rule can run on to the next space again. This also closes the low-severity finding of the last security review (`https://a.fi**-//evil.com/x`).
- `tidyNotes`, `tidyLine` and `boldPair` go away: the code writes every marker itself, always in pairs.

**Building the text** (`NotesComposer`, new, `extractor/notes-composer.ts`). A pure class:

- It writes the fields in the order of the table and leaves out empty ones. There is one blank line before and after each bullet list, and none at the start or end.
- Labels come from a constant per `ExtractionLanguage`, next to `EXTRACTION_LANGUAGE_NAMES`.
- It leaves out a technology that a requirement already names as a whole word. `Java` is not found in `JavaScript`, and `C` is not found in `C#`.
- It drops repeated items in a list, ignoring case.

**Length.** The result stays within 1,500 characters without a cut inside a label:

- at most 160 characters for a text field and 200 for a list item, cut at a word, and at most 15 items in a list;
- when the text is still too long, whole items are removed from the end of `other`, `offer`, `tasks`, `advantages`, `tech` and then `requirements`, in this order. Location, dates and salary always stay.
- These numbers are estimates. The report of step 3 shows how often something was removed.

**Telling the user.** The composer returns the text and `shortened`. It is `true` when any fact was cut or removed: a value over its length, items over the 15, or items removed because the text was too long. Leaving out a repeated item or technology does not count.

- **API:** `VacancyExtractionResponseDto` gets `notesShortened: boolean`, always present, `false` when `notes` is `null`. The log line gets the same flag, never the text.
- **Web:** the autofill notice in the create form, which already says what was filled in, adds: "Some details didn't fit in Notes. Check the vacancy page for the rest." It is part of the same live region, so a screen reader reads it. It shows also when the user's own notes were kept and the found text is only offered, and it goes away with Undo or a new autofill.
- The flag is not saved with the application, and nothing is written into the notes themselves: the user would have to delete it by hand.
- **Deploy order:** the web schema reads a missing flag as `false`, and the old web ignores the new field, so either side can go live first.

**Prompt.** The injection rule and the five most important rules stay first, translation at the top. The format rules (labels, bullets, blank lines, order, markup, repeated technologies) are removed. One short line per field replaces them. The Finnish example stays and answers with fields. The rule on escaped line breaks becomes "valid JSON on one line, no line breaks inside values".

**Provider.** `response_format` stays `json_object`. A JSON schema would be stricter, but not every OpenAI-compatible provider supports it.

## Steps

`backend-developer` and `frontend-developer` write the code, tests and docs of their app; the main session checks and commits.

### PR 1: `feature/api-notes-fields`

1. **Build notes from fields**
   - New: `interfaces/vacancy-facts.interface.ts`, `extractor/notes-composer.ts` and its spec. Changed: `vacancy-extraction.constants.ts` (labels, limits), `vacancy-extraction.module.ts`.
   - Nothing uses the composer yet. Risk: Low
   - Commit: `feat(api): build vacancy notes from fields`
2. **Ask the model for fields**
   - Changed: `interfaces/model-answer.interface.ts`, `extraction-answer.reader.ts`, `vacancy-prompt.builder.ts`, `draft-cleaner.ts`, `vacancy-extractor.ts`, `interfaces/vacancy-draft.interface.ts`, `dto/vacancy-extraction-response.dto.ts`, `vacancy-extraction-response.mapper.ts`, the logger, their specs, `vacancy-extraction.service.spec.ts`, `test/vacancy-extraction.e2e-spec.ts`, `evals/runner/eval-wiring.ts`, `apps/api/docs/vacancy-extraction.md`.
   - Changed on purpose, each named in the commit body: prompt assertions on format rules, and cleaner assertions on pairing markers. Every link, HTML and injection case stays, moved to field values where needed. In the API e2e tests the fake model answers with fields, the expected `notes` hold the same facts with labels, and the response has `notesShortened`. One new e2e case: an answer that is too long gives `true`.
   - Depends on: 1. Risk: Medium (model behaviour, security-relevant cleaning)
   - Commit: `feat(api): ask the model for vacancy facts as fields`
3. **Check fields in the eval**
   - Changed in `apps/api/evals/`: `runner/sample-runner.ts` (raw notes are now the raw field values as text), `scoring/`, `interfaces/`, `report/report-printer.ts`, their specs.
   - Must-keep facts are checked in the final notes too, so a removed item is noticed. The language, missing-fact and link checks stay.
   - The counts of bold labels and format problems go away, because code writes the format. New, not gated: answers where a field had to be converted, notes where items were removed, and uses of `other`.
   - The report prints the final notes, as the user will see them.
   - Depends on: 2. Risk: Low
   - Commit: `test(api): check vacancy fields in the eval`

   **Checkpoint: the user runs the eval.** At most two rounds of prompt changes, each a new `fix(api): ...` commit and a run approved by the user.

Reviewers in parallel after step 3: `code-reviewer`, `security-reviewer` (cleaning, prompt, response).

### PR 2: `feature/web-notes-shortened`

4. **Tell the user that details are missing**
   - Changed in `apps/web/src`: `entities/application/api/vacancy-extraction.schema.ts`, and in `pages/application-form` `model/autofill-copy.ts`, `model/use-vacancy-autofill.ts`, `ui/AutofillNotice.tsx`, with their tests. In `apps/e2e`: `support/extraction.ts`, `specs/vacancy-autofill.spec.ts`, `docs/e2e.md`. Docs: `apps/web/docs/mvp-plan.md` (17.7).
   - Depends on: the field name from step 2 only, so it can be written at the same time. Risk: Low
   - Commit: `feat(web): say when autofill notes are shortened`

Reviewers in parallel: `code-reviewer`, `fsd-reviewer`.

## Testing

- **Composer:** the full target text; one field only; no fields gives `null`; blank lines around lists; order; the repeated technology cases above; repeated items; every length rule, with location and dates kept; at most 1,500 characters for the largest input.
- **Shortened flag:** `true` for each of the three causes, `false` for a text that fits, for repeated items and for `null` notes.
- **Web:** the message shows for `true`, with filled notes and with offered notes; not for `false` or a missing flag; it goes away after Undo and after a new autofill. One e2e test on desktop and mobile, without sideways scroll.
- **Reader:** each accepted slip, each refused type, the old text form of `notes` refused, extra keys ignored.
- **Cleaner:** all current link, HTML and hidden-character cases on a field value; `**`, `- ` and line breaks inside a value; the security review case; a fast result on 20,000 characters.
- **Extractor:** fields to final notes; `notes: null`; one retry on a wrong type.
- **Prompt:** translation first, every field named, the example parses and passes the reader, and its notes are in English.
- **Suites:** all API unit and e2e tests, lint, typecheck, build. All web unit tests and the web e2e suite, also on both branches together.

## Eval

Compared with the fifth run at `c20a138` (20 pages, 2 runs each, `deepseek-flash`). Accept when:

- the gate passes, with 0 untranslated notes, 0 links and 0 obeyed injections;
- must-keep facts are 18 of 18, and company and role together at least 95%;
- at most 2 of 40 runs need a retry. The earlier runs had 0 to 2, so "exactly 0" would only measure chance;
- the average time stays below 2 seconds;
- normal ads are not shortened: at most the two long samples may have the flag;
- `other` does not hold facts that have a field of their own (read by hand);
- the user has read the notes, one Finnish ad from a real link included, and likes them.

If this fails after two rounds, the branch is dropped and the current version stays.

## Risks

- **A fact without a field is lost.** The `other` list, must-keep checks on the final notes, reading by hand.
- **A fact lands in the wrong field**, such as a start date in the offer. The new `startDate` field and one line per field help, but code cannot check the meaning.
- **The model invents values to fill fields.** The rule on `null`, the example with empty fields, the missing-fact check. As today, notes are not compared with the page.
- **More output tokens** for field names and `null` values. The report shows the count. The limit of 1,024 tokens per answer stays; an answer cut there is invalid JSON and would show up as a retry.
- **Weaker cleaning after the rewrite.** All current cases stay and `security-reviewer` compares old and new output on random input.

## Not in this plan

The separate fields in the API response or database, editing fields in the form, other languages, translation of saved notes, a JSON schema for the provider, `company` and `role`.

## Not verified

- How the model fills the fields, its token count and time. No eval was run for this plan.
- The length limits per field.
- Whether the shorter prompt keeps the injection results. The eval has 5 injection pages.
