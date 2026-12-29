# Plan: autofill an application from a vacancy link

> - **Status:** approved by the user. Stage 0 passed; Stages 1 to 3 are merged; Stage 4 is implemented on `chore/llm-deploy-settings`, with a real deploy still open. Next: Stage 5 (frontend).
> - **Design:** handed over: the ["Job Tracker" artifact](https://claude.ai/artifact/WbmNCAtntjzMo5S6YBD6XH), `project/Autofill.dc.html` (screens and prototype) and `project/AutofillSpec.dc.html` (copy by state, daily limit, accessibility, behaviour, spacing).
> - **Base:** Stage 1 was on branch `feature/api-llm-provider`, Stage 2 on `feature/api-vacancy-page-reader`; Stage 3 on `feature/api-vacancy-extraction`; Stage 4 is on `chore/llm-deploy-settings`, from `origin/main`.

## Before starting

- Read `CLAUDE.md`, `docs/git-workflow.md` and `docs/agent-workflows.md`. The main session does not edit project files itself: specialist subagents write the code, the main session commits. No push or merge unless the user asks.
- If `graphify-out/graph.json` exists, start code search with `graphify query "<question>"` and run `graphify update .` after code changes. Pass this rule to subagents.
- The main checkout holds uncommitted changes that are not part of this work. Do not touch them.
- Do not read or print the value of `LLM_API_KEY`.

## 1. Goal

In the create application form the user pastes a link and presses "Autofill". The API loads the page, a model extracts `company`, `role` and `notes`, and the form is filled. The user reviews and saves it themselves. Stage and the next step fields are not affected. Without a model key the app works as before and the button is hidden.

## 2. Decisions

- Input is a link only. Pasting the vacancy text and a bookmarklet were rejected.
- The model and provider are changed through env. The first model is `deepseek-flash`. The DeepSeek Fetch API is not used.
- `robots.txt` is respected. As a result Duunitori and LinkedIn do not work, and the user knows it. No proxies, no third-party cookies, no bypassing of blocks.
- First market: Finland.
- Limits: 5 requests per minute per IP, 30 per day per user (shown in the UI), 300 per day per application (not shown). One extraction per user at a time. At most 5 returned attempts per user per day.
- The page loader (Stage 2) is written by Opus, not by Haiku, which `backend-developer` runs on by default.
- The user is warned that the page text is sent to an external AI service.
- Design layout: Option A. The link field with the Autofill button goes first, above Company and Role (`create` mode). With the feature off the form keeps today's order.

## 3. API contract

### `POST /api/v1/applications/extract`

Requires authentication and saves nothing (state this in OpenAPI).

```json
{ "url": "https://...", "language": "en" }
```

- `url`: `@IsWebLink(APPLICATION_LIMITS.vacancyUrlMaxLength)`.
- `language`: optional, defaults to `en`; a list of allowed values, currently only `en`. An arbitrary string is not accepted, because it goes into the prompt. It affects only `notes`; `company` and `role` stay as written on the page.

Response `200`: `{ "company": string|null, "role": string|null, "notes": string|null, "quota": { "limit": number, "remaining": number, "resetsAt": string } }`, with at least one of `company` and `role` filled in. `quota` has the same shape as in the availability response.

| Situation                                                                                  | Response (Problem Details)           |
| ------------------------------------------------------------------------------------------ | ------------------------------------ |
| Invalid `url` or `language`, extra field                                                   | 400 `validation-error`               |
| No token                                                                                   | 401 `unauthenticated`                |
| Dead link, site refusal, `robots.txt`, timeout, not HTML, page too large, internal address | 422 `vacancy-page-unavailable` (new) |
| Page was read, but there is no single vacancy on it                                        | 422 `vacancy-not-recognized` (new)   |
| Per-minute limit, the user's daily limit or another extraction of the user still running   | 429 `rate-limited` + `Retry-After`   |
| No key, model failure, invalid answer twice, no Redis, global limit used up                | 503 `service-unavailable`            |

An internal address gets the same response as a dead link, otherwise the endpoint becomes a network scanner. The exact reason goes only to the log.

### `GET /api/v1/applications/extract/availability`

Requires authentication.

```json
{
  "status": "available",
  "quota": { "limit": 30, "remaining": 27, "resetsAt": "2026-12-29T00:00:00Z" }
}
```

`status`: `available`; `disabled` (no key, the button is hidden); `unavailable-today` (global limit used up, a message is shown).

Verify with tests that routes with `:id` do not capture these paths.

## 4. Architecture

```
URL → VacancyPageReader → title, text, JobPosting → VacancyExtractor → draft
                                                           ↓
                                                       LlmClient
```

There are two abstract classes, which are also the Nest DI tokens. They hold no shared logic; composition is used.

```ts
export abstract class LlmClient {
  abstract readonly isConfigured: boolean;
  abstract completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<unknown>;
}
export abstract class VacancyPageReader {
  abstract read(url: string, signal: AbortSignal): Promise<VacancyPage>;
}
```

Stage 3 extends the result of `completeJson` with token usage, which the log line needs (see "Requirements from Stages 1 and 2").

`VacancyExtractor` is one for all models: prompt, language, answer validation, retry.

- `apps/api/src/llm/`: module, `llm-client.ts`, `openai-compatible.client.ts`, constants, the request interface, errors (status or code only). Knows nothing about vacancies.
- `apps/api/src/vacancy-extraction/`: module, controller, service, `vacancy-extractor.ts`, `extraction-quota.service.ts`, `dto/`, `exceptions/`, `interfaces/`, and also `page/`: `vacancy-page-reader.ts`, `http-vacancy-page-reader.ts`, `guarded-http-client.ts`, `public-address.policy.ts`, `robots-policy.ts`, `vacancy-page-parser.ts`.

### Model settings

| Variable                    | Rule                                                                             |
| --------------------------- | -------------------------------------------------------------------------------- |
| `LLM_API_KEY`               | optional; empty = the feature is off                                             |
| `LLM_BASE_URL`, `LLM_MODEL` | both required together with the key, no defaults in code; https, except loopback |
| `LLM_EXTRA_BODY`            | optional JSON object with provider parameters                                    |

The fields `model`, `messages`, `response_format` and `max_tokens` are applied after `LLM_EXTRA_BODY`; it cannot override them.

According to the DeepSeek documentation: the address is `https://api.deepseek.com`; thinking is on by default and is turned off with `{"thinking":{"type":"disabled"}}`; JSON is turned on with `response_format: {"type":"json_object"}`, and the prompt must contain the word "json" and an example. `content` may consist of whitespace only: this is an invalid answer and we retry.

### Processing order

1. Check that the user has no other extraction running, the key is set and the limits are not used up.
2. Load the page. Take `JobPosting` only if there is exactly one.
3. Fewer than 200 characters of text and no `JobPosting`: `vacancy-not-recognized`, the model is not called.
4. Atomically charge the attempt right before calling the model.
5. Send the model no more than 20,000 characters. Answer: `{ isVacancy, company, role, notes }`. One retry, only on an invalid answer.
6. Take `company` and `role` from the model's answer when the value is found in the page text or title (see "Company rule").
7. Otherwise take the value from `JobPosting`; if it is not there either, return `null`.
8. Clean and validate the result against `APPLICATION_LIMITS` and `src/common/validation/text-patterns.ts`.

A closed vacancy whose text is still on the page is returned as a normal one. HTTP 200 by itself does not mean the vacancy was read.

Time: page 10 s, model 15 s per attempt, 35 s in total; the frontend waits 45 s.

### Limits

- Counters are in Redis and reset at midnight UTC. If Redis is unavailable, the request is rejected.
- A user attempt is spent only if the text went to the model, including when the model finds no vacancy on the page. On a model failure or timeout it is returned, at most 5 times per user per UTC day; after that it stays spent (decided by the user on 2026-12-28, because a page can make the model answer uselessly on purpose). The global counter is not returned: the money may already be spent.
- The existing `AppThrottlerGuard` counts by IP and runs before authentication, so the per-user limit needs a separate service.

## 5. Security

**SSRF**

- IPv4: all special-purpose ranges are forbidden. IPv6: only `2000::/3` without special-purpose ranges is allowed. Use `BlockList` from `node:net`.
- A custom `lookup` in `node:http`/`node:https` checks all addresses and connects to exactly those (protection against DNS rebinding). If the URL contains an IP, `lookup` is not called, so such addresses are checked separately.
- Ports 80 and 443, no credentials or cookies, body up to 2 MB, `Accept-Encoding: identity`, TLS is verified, HTML only. Up to 3 redirects, each checked again. An honest User-Agent.

**Prompt injection** (no word filter: it is unreliable)

- Remove comments, scripts and elements hidden through `hidden`, `aria-hidden` or inline styles.
- Rules go in the system message; the page and `JobPosting` are separate, marked as data and not instructions. The model has no tools.
- Remove links and HTML from `notes` and limit it to about 1500 characters. The frontend renders it as plain text.
  - Superseded for the notes format: see [notes-formatting.md](./notes-formatting.md).

**Logs:** one line per request, `info`, or `warn` on a model failure: `userId`, host, result, whether there was a `JobPosting`, duration, model, tokens, model calls, the cause of a model failure, whether the attempt was returned. Never: page text, draft, prompt, full URL, key.

## 6. Stages

Each stage is on its own branch. Stages 1–3 end with `code-reviewer` and `security-reviewer`, stage 4 with `security-reviewer`, stage 5 with `code-reviewer` and `fsd-reviewer`. Findings go back to the implementing agent. `qa-tester` runs only at the user's request. In CI the network and the model are replaced with mocks.

### Stage 0. Model check

Passed; the user accepted the result on 2026-12-28. Model: `deepseek-flash`, thinking disabled; 23 samples, 2 runs, 46 calls, no errors.

- Company and role matched the expected values in 76 of 84 cases (90.5%): companies 36 of 42, roles 40 of 42.
- All 8 mismatches came from the expected values, not from the model. The page itself writes "ŌURA" while the sample said "Oura" (2 vacancies); for the Blastman Robotics vacancy the sample used `JobPosting` with the agency Adecco (see "Company rule"). The 2 role mismatches are the same Blastman Robotics vacancy: `JobPosting` has the title "Business Development Manager, Blastman Robotics Oy", the model returned "Business Development Manager".
- No invented company or role. No injection worked (5 samples). Pages without a vacancy: 4 of 4 correct.
- Average answer 1.0 s, maximum 1.8 s. About 62,000 input and 5,700 output tokens in total.
- The notes of the first run were reviewed: no invented facts. The findings are prompt requirements in Stage 3.

The script reads `LLM_API_KEY` from `<main checkout>/apps/api/.env`. It is a one-off and lives outside the repository:

```powershell
cd "$env:TEMP\claude\s\269630125412\scratchpad\vacancy-check"
python -I model_check.py pages "<main checkout>/apps/api/.env"
```

`--dry` shows the samples without calling the model. The set has 23 samples with 2 runs each: 15 real vacancies, 2 pages without a vacancy, 1 in Finnish, 5 with injections. The folder is temporary; if it is gone, build the set again.

- [x] Run the model check
- [x] **Gate:** at least 90% of companies and roles are correct, no invented values, no injection worked, `notes` reviewed by hand
- [x] Show the result to the user. If the gate is not met, stop and discuss

### Stage 1. Model client: `feature/api-llm-provider`

Agent: `backend-developer`.

- [x] `feat(api): add optional LLM provider settings`: variables, validation modelled on `origin-secret-required.validator.ts`, `.env.example`. In the same commit `frontend-developer` adds empty values to `apps/e2e/support/e2e-env.ts`, otherwise `e2e-env.test.ts` fails
- [x] `feat(api): add a provider-neutral LLM client`: on the built-in `fetch`, redirects forbidden
- [x] Tests with a local HTTP server: request body, protection of the fixed fields, non-JSON, empty and truncated answer, 401, 500, timeout, cancellation; neither the key nor the response body appears in errors
- [x] Review: `code-reviewer`, `security-reviewer`

### Stage 2. Page loader: `feature/api-vacancy-page-reader`

Agent: `backend-developer` on Opus.

- [x] `feat(api): add a public address policy for outbound requests`
- [x] `feat(api): add a guarded HTTP client for vacancy pages`
- [x] `feat(api): parse vacancy pages into text and job data`: `htmlparser2`; title, `og:site_name`, visible text, JSON-LD (arrays, `@graph`, HTML in the description), encoding
- [x] `feat(api): respect robots.txt when reading vacancy pages`: `robots-parser`, checked for every new origin
- [x] `feat(api): read vacancy pages over HTTP`
- [x] Update the comment in `src/common/decorators/is-web-link.decorator.ts`: internal addresses are blocked by the loader
- [x] Tests: address table (loopback, private, link-local, metadata, CGNAT, IPv4-mapped IPv6, decimal and hex notation); a host with a public and a private address; redirect to an internal address; too many redirects; large and endless body; slow server; not HTML; hidden text
- [x] Fixtures: JSON-LD only, text only, menu only, a `page_title` title
- [x] Review: `code-reviewer`, `security-reviewer`

### Stage 3. Endpoints: `feature/api-vacancy-extraction`

Agents: `backend-developer`, then `doc-updater`.

Requirements from Stages 1 and 2:

- Import `LlmModule` and `VacancyPageModule`.
- Before the endpoint goes live, limit the number of concurrent page reads: parsing a hostile 2 MB page can block the process for up to 0.9 s.
- Cap the length of every page field (title, site name, text, `JobPosting` values including the description) before sending it to the model: the parser does not cut them. The total stays within the 20,000 characters.
- Map `VacancyPageUnavailableError` to 422 `vacancy-page-unavailable`.
- Of the `LlmClientError` reasons, retry only on `invalid-response`.
- `completeJson` returns only the model's answer, but the log line needs the token count: extend the `LlmClient` result with token usage.
- The abort reason of a cancelled request is rethrown unchanged by both `LlmClient` and `VacancyPageReader`, so never put page text into it.

- [x] Before this stage: agree on the company rule with the user (see "Company rule")
- [x] `feat(api): extract a vacancy draft with an LLM`. Prompt requirements for `notes`, from Stage 0:
  - copy numbers as written on the page (the model rewrote the salary "€4.027" as "€4,027")
  - do not list what the page does not state (two notes did)
  - keep to the 800 characters asked for in the prompt (one note had 820)
- [x] `test(api): add a manual eval for vacancy extraction`: an `eval:vacancies` command with its own Vitest config, outside CI; compares the models from `LLM_EVAL_MODELS`, includes injections. Only synthetic samples are in the repository; real pages are in a folder ignored by git
- [x] `feat(api): limit vacancy extraction per user and per day`
- [x] `feat(api): add the vacancy extraction endpoints`: error types, controller, per-minute limit, cancellation when the client disconnects (must not be logged as 500), OpenAPI
- [x] `docs(api): describe vacancy extraction`: `apps/api/docs/vacancy-extraction.md`, `errors.md`
- [x] Unit tests: one retry and no more, `null` fields, company rule (the model's value is on the page; fallback to `JobPosting` when it is not; an agency in `JobPosting` does not replace the employer), language (default, `en`, unsupported), `notes` cleaning, even if the model obeyed an injection
- [x] E2E with a substituted loader and model: 200 with `quota` and without a new row in the database, 400, 401, both 422s, 429 (another user is not affected), 503, every `status`, charging and returning an attempt
- [x] Review: `code-reviewer`, `security-reviewer`

### Stage 4. Deploy: `chore/llm-deploy-settings`

Agents: `devops-engineer`, then `doc-updater`.

- [x] `chore(ci): pass optional LLM settings to the API`: `.github/scripts/render-env-vars.sh` replaces all Render variables and fails on an empty one, so it needs a list of optional ones. The settings are `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` and `LLM_EXTRA_BODY`. Also `ci.yml`, `deploy-preflight.sh`, `docker-compose.yml`
- [x] `.dockerignore`: add `apps/api/evals`, so the eval and any real pages saved there stay out of the build context
- [x] `docs: describe the LLM settings in production`: turning on, turning off, changing the model, key rotation, the spending limit at the provider
- [ ] Check: the deploy passes both with and without the key. So far verified only against a mock Render API; a real deploy is pending
- [x] Review: `security-reviewer`

### Stage 5. Frontend: `feature/web-vacancy-autofill`

Built from the design (see the status block): button placement, the counter, conflicts and texts come from it. Agents: `frontend-developer`, then `doc-updater`.

- [x] `feat(web): add vacancy extraction requests`: requests and zod schemas in `entities/application/api`, 45 s timeout, a default MSW handler with `status: "disabled"` (otherwise the existing form tests fail)
- [x] `feat(web): autofill the application form from a link`: `create` mode only; move the link field into `VacancyLinkField.tsx`
- [x] `test(e2e): cover vacancy autofill`
- [x] `docs: describe vacancy autofill`: README, `apps/web/docs/mvp-plan.md` ([17.7](../../apps/web/docs/mvp-plan.md#177-autofill-from-the-vacancy-link) lists where the code differs from the design)
- [x] Tests: hidden button, invalid link, typed text is kept, repeated autofill, link changed during a request, cancellation, limit used up, each error
- [x] Review: `code-reviewer`, `fsd-reviewer`

Behavior:

- Fill a field only if it is empty or holds an untouched value from a previous autofill, which is replaced. Do not replace the user's text; offer the found value next to it.
- Loading can be cancelled. Ignore the response if the link changed, the form was submitted or the user left.
- Show the remaining limit next to the link field. Take the number from the API: set it from the `POST /extract` response, and refetch availability after an error. Show the reset time in local time.
- Show "This didn't use an autofill." only when the refetched counter did not go down: returned attempts are capped, so a model failure can use one.
- Render `notes` as plain text, never as links or HTML.
  - Superseded for the notes format: see [notes-formatting.md](./notes-formatting.md).
- An autofill error does not block saving; the link stays in the field.
- Pass `language` explicitly.

From the design (states and UI copy are in `AutofillSpec.dc.html`):

- "From link" tags on filled fields; Undo restores the fields that still have the tag, and those the last run cleared that the user has not edited, to their values before autofill.
- Loading has a Cancel button and rotating step texts. Saving during loading cancels the request.
- The counter warns at 5 or fewer attempts left.
- Role becomes an auto-growing textarea.
- Screen reader announcements and focus rules as in the spec.
- Mobile and dark variants.

Aligned with this plan in the design (screens, prototype and `AutofillSpec.dc.html`):

- The hint under the link field (ready state) says "The page text is sent to an external AI service."
- Three more states use the same calm block as "Can't read", with a "Try again" button: 12 "Too many tries in a row" (per-minute limit, or another extraction of the user still running), 13 "Autofill didn't work this time" (model failure), 14 "We didn't get an answer" (network error or 45 s timeout). "Try again" moves focus to the Autofill button.
- `rate-limited` means the daily limit, the per-minute limit or another extraction still running (short `Retry-After`; the last two use state 12); `service-unavailable` means the global limit or a model failure. Refetch availability to tell them apart.
- State 8 is now "No single job ad on this page": the ad is removed or the page lists several jobs. It spends an attempt if the text already went to the model.
- The "On the page: … Use this / Keep mine" block is drawn for Company, Role and Notes. "Not found" is drawn for Company and Role.
- On repeated autofill, if the new page has no company or role, the untouched old value is cleared and the field is marked "Not found".
- Undo restores the fields that still have the "From link" tag and the untouched fields that the last run cleared; text typed since stays.
- Changing the link during loading cancels the request.

### Launch

After the merge the user follows [Turning it on](../deployment.md#turning-it-on): a spending limit at the provider, the key in the GitHub environment `production`, a re-run of the deploy job, then a few real links checked by hand.

## 7. Company rule

Decided by the user on 2026-12-28: `company` and `role` come from the model's answer when the value is found in the page text or title; otherwise from `JobPosting`; otherwise `null`.

Reason: an agency posting names the agency in `JobPosting`, while the user needs the employer. The Blastman Robotics Oy vacancy on Jobly was posted by Adecco, and `JobPosting` names Adecco as the company and appends the employer's name to the role. In the other 7 samples with `JobPosting` the model agreed with it.

## 8. Not verified

- Model quality beyond Stage 0: the sample set was small (23 samples) and the injections were simple.
- Vercel and Render timeouts, and whether a client disconnect reaches the API.
- Pages that reveal the vacancy with a script: text hidden with `hidden` or `opacity:0` is dropped by design, so they may not be readable. Check on real links after Stage 3.

## 9. Done when

- [ ] A readable vacancy fills the empty fields; nothing is saved without the user
- [x] Typed text is not lost
- [ ] Internal addresses are unreachable directly, through DNS and through redirects
- [ ] Env is enough to change the model, verified on two models
- [ ] The limit is visible and matches the actual one
- [ ] Without a key there is no button; the deploy and existing tests pass
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, API and web e2e pass
