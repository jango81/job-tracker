# Vacancy extraction

Last updated: 2026-12-31

How the Job Tracker API reads a vacancy from a link: it loads the public page, asks an AI model for the company, the role and short notes, and returns them as a draft for the create form. It also stores the company logo it finds on the page. **No application is saved.** The user checks the draft and creates the application with `POST /api/v1/applications` (see [applications.md](./applications.md)). The page text is sent to an external AI service.

Entry points:

- `apps/api/src/vacancy-extraction/vacancy-extraction.controller.ts` (`VacancyExtractionController`): both endpoints
- `apps/api/src/vacancy-extraction/vacancy-extraction.service.ts` (`VacancyExtractionService`): one request under the total time limit, the logo step, the refund and the log line
- `apps/api/src/vacancy-extraction/logo/vacancy-logo.service.ts` (`VacancyLogoService`): finds, loads, stores and claims the company logo
- `apps/api/src/vacancy-extraction/vacancy-extraction-pipeline.ts` (`VacancyExtractionPipeline`): the order of the steps
- `apps/api/src/vacancy-extraction/vacancy-extraction-failure-policy.ts` (`VacancyExtractionFailurePolicy`): for every failure, the log result, the refund and the error the client gets
- `apps/api/src/vacancy-extraction/quota/extraction-quota.service.ts` (`ExtractionQuotaService`): the daily limits in Redis
- `apps/api/src/vacancy-extraction/user-extraction-slots.ts` (`UserExtractionSlots`): one running extraction per user
- `apps/api/src/vacancy-extraction/vacancy-extractor.ts` (`VacancyExtractor`): prompt, model call, retry and draft checks
- `apps/api/src/vacancy-extraction/page/` (`VacancyPageModule`): the safe page loader and the HTML parser
- `apps/api/src/llm/` (`LlmModule`, `LlmClient`): client of any OpenAI-compatible provider
- `apps/api/evals/`: the manual eval with real models
- `apps/api/src/vacancy-extraction/extractor/draft-cleaner.ts` (`DraftCleaner`): the cleaning of every value of `notes` (see [Notes format](#notes-format))
- `apps/api/src/vacancy-extraction/extractor/notes-composer.ts` (`NotesComposer`): builds the notes text from the cleaned values, with the labels, order, blank lines and length limits

## Endpoints

Both require an access token. The user comes from the token (`@CurrentUser()`), never from the request.

| Method and path                                 | Success                                    | Errors                  |
| ----------------------------------------------- | ------------------------------------------ | ----------------------- |
| `POST /api/v1/applications/extract`             | `200`, `VacancyExtractionResponseDto`      | 400, 401, 422, 429, 503 |
| `GET /api/v1/applications/extract/availability` | `200`, `ExtractionAvailabilityResponseDto` | 401, 429, 503           |

The error types, and how to tell apart the cases of `429` and `503`, are in [errors.md, "Vacancy extraction errors"](./errors.md#vacancy-extraction-errors).

### Extract

```json
{ "url": "https://jobs.example.com/backend-developer", "language": "en" }
```

- `url`: an absolute `http` or `https` link without credentials, at most 2048 characters (`IsWebLink`).
- `language` (optional): the language of `notes`. Only `en` is supported, and it is the default. `company` and `role` stay as written on the page.
- Any other field is rejected with `400`.

```json
{
  "company": "Acme Oy",
  "role": "Backend Developer",
  "notes": "**Location:** Helsinki, hybrid\n**Employment:** Full-time\n\n**Requirements**\n- Python\n- PostgreSQL",
  "notesShortened": false,
  "logoKey": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "quota": { "limit": 30, "remaining": 27, "resetsAt": "2026-12-29T00:00:00Z" }
}
```

`company`, `role` and `notes` can each be `null`, but at least one of `company` and `role` is set. `notes` is text in the [format below](#notes-format). `notesShortened` is `true` when a fact was cut to its limit, dropped for length, or left out because a list had more than 15 items to show, or because a value did not settle while it was cleaned; repeated items do not count, and it is `false` when `notes` is `null`. The user sees the flag as a message in the form, but it is deliberately not saved with the application or written into the notes, because the user would have to delete that text by hand. The text of the notes is never logged. `quota` is the user's quota after this attempt; `resetsAt` is the next midnight UTC.

`logoKey` is the key of the stored company logo (64 lowercase hex characters), or `null` when none was found or stored. The client sends it back on `POST /api/v1/applications` to attach the logo. It is valid for the same user for 24 hours.

### Availability

It reads the state and changes nothing.

| `status`            | Meaning                                                                      | `quota`          |
| ------------------- | ---------------------------------------------------------------------------- | ---------------- |
| `available`         | The feature is on. `remaining` can be `0` when the user has no attempts left | the user's quota |
| `unavailable-today` | The limit of the whole application is used up until midnight UTC             | the user's quota |
| `disabled`          | No model is configured (see [Settings](#settings))                           | `null`           |

## Order of steps

1. Rate limit per IP, access token and body validation.
2. The user has no other extraction running or waiting, otherwise `429` with `Retry-After: 5`. Nothing is charged.
3. The model is configured, otherwise `503`.
4. The user and the application have attempts left, otherwise `429` or `503`. No page is read without attempts.
5. The page is read, after waiting for a free slot if needed. An unreadable page is `422 vacancy-page-unavailable`.
6. The page has a schema.org `JobPosting` or at least 200 characters of visible text, otherwise `422 vacancy-not-recognized` without a model call.
7. One attempt is charged to the user and to the application, in one atomic Redis script. The limits are checked again here, so parallel requests never exceed them.
8. The page text goes to the model. An unusable answer (not the expected JSON) is retried once; a timeout, a network error or an error status is not.
9. The answer is checked against the page and cleaned (see [Company rule](#company-rule)). No single vacancy, or neither company nor role, is `422 vacancy-not-recognized`.
10. The logo step (`VacancyLogoService`): find the candidates, download the first acceptable image, store it and claim the key for the user in Redis (`logo:claim:v1:<userId>:<key>`, 24 hours). Without configured storage nothing runs. It has its own time limit and the user's extraction still counts as running. A logo problem only makes `logoKey` `null`: it never changes the draft, the quota or the spent attempt.

When the client disconnects, the page read and the model call are cancelled, and nothing is answered. A disconnect during the logo step stops that step, and the request is logged as a success, because the draft was made and charged.

## When an attempt is spent

An attempt is spent when the page text goes to the model.

| Case                                                                                        | User's attempt                                    |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| A draft is returned                                                                         | spent                                             |
| The model finds no single vacancy, or no company and no role                                | spent                                             |
| The client leaves during the model call                                                     | spent                                             |
| The model fails, or the time limit passes during the model call                             | returned, at most 5 times per UTC day; then spent |
| The page cannot be read, or has too little text                                             | never charged                                     |
| A limit, another running extraction, a full queue or a disabled feature refuses the request | never charged                                     |

- **Refunds are capped** at 5 per user per UTC day (`refundsPerUserPerDay`), because a page can make the model answer uselessly on purpose, and every such call costs money. After that a failed attempt stays spent, and the client still gets `503`.
- Only the user's attempt is returned. The attempt of the application stays spent, because the call may have cost money.
- A refund goes to the UTC day of the charge, also after midnight, and happens at most once per charge. If Redis fails during a refund or does not answer within 2 s, the error is sent without waiting longer and a warning is logged.

## Limits

| Limit                                 | Value                                                                                       | Constant                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Extract requests per client IP        | 5 per minute                                                                                | `VACANCY_EXTRACTION_THROTTLE`              |
| Availability requests per client IP   | 100 per minute                                                                              | `DEFAULT_THROTTLE`                         |
| Attempts per user                     | 30 per UTC day                                                                              | `DEFAULT_EXTRACTION_QUOTA_LIMITS`          |
| Refunds per user                      | 5 per UTC day                                                                               | `DEFAULT_EXTRACTION_QUOTA_LIMITS`          |
| Extractions per user at the same time | 1; a second one gets `429`                                                                  | `UserExtractionSlots`                      |
| Attempts of the whole application     | 300 per UTC day                                                                             | `DEFAULT_EXTRACTION_QUOTA_LIMITS`          |
| Page reads at the same time           | 4, with 20 more waiting; then `503`. Logo downloads share them; a full queue means no logo  | `VACANCY_EXTRACTION_LIMITS`                |
| Whole extraction                      | 35 s, queue and retry included                                                              | `VACANCY_EXTRACTION_LIMITS`                |
| Logo step                             | 5 s after the extraction, so 40 s at worst; the web app waits 45 s                          | `VACANCY_EXTRACTION_LIMITS`                |
| Loading a page                        | 10 s, `robots.txt` and redirects included                                                   | `DEFAULT_PAGE_LOADER_OPTIONS`              |
| DNS query                             | 1 s per try, 2 tries                                                                        | `DEFAULT_HOST_RESOLVER_OPTIONS`            |
| Model call                            | 15 s per call, at most 2 calls                                                              | `LLM_REQUEST`, `VACANCY_EXTRACTION_LIMITS` |
| Page size                             | 2 MiB                                                                                       | `DEFAULT_PAGE_LOADER_OPTIONS`              |
| `robots.txt` size                     | 512 KiB                                                                                     | `DEFAULT_PAGE_LOADER_OPTIONS`              |
| Redirects                             | 3                                                                                           | `DEFAULT_PAGE_LOADER_OPTIONS`              |
| Model input, rules included           | 20,000 characters; a longer page is cut (see below)                                         | `VACANCY_EXTRACTION_LIMITS`                |
| Model output                          | 1,024 tokens per call                                                                       | `VACANCY_EXTRACTION_LIMITS`                |
| `company`, `role`                     | 200 characters each; a longer value is dropped                                              | `APPLICATION_LIMITS`                       |
| `notes`                               | 1,500 characters; whole items are removed from the end when longer                          | `VACANCY_EXTRACTION_LIMITS`                |
| Notes fields                          | text fields 160 characters, list items 200, 15 items per list; longer text is cut at a word | `VACANCY_EXTRACTION_LIMITS`                |

The model input is shared between the `JobPosting` description and the visible text (`PageInputBuilder`). The description is sure of its first 4,000 characters, the visible text gets what is left, and the description may use what the text does not need.

The daily counters live in Redis, so all API instances share them, and they fail closed: without Redis the answer is `503`. The page read limit and the one extraction per user are per process. The first exists because parsing a hostile page can block the event loop for a moment; the second stops one account from taking all the page reads.

## Company rule

`company` and `role` are each chosen in this order (`DraftGrounder`):

1. the model's value, when it appears as whole words in the page title or visible text (case, accents and punctuation are ignored). Only the first 300 characters of the title and the first 20,000 of the text are searched;
2. the value from the page's `JobPosting`;
3. `null`.

The first check stops invented values. The model goes before `JobPosting` because a recruiting agency often names itself there, while the user needs the employer.

## Finding the company logo

`LogoCandidateFinder` gives at most 3 different addresses, best first:

1. The `logo` of `hiringOrganization` in the `JobPosting` (a URL, an `ImageObject` or a list of them), unless that organisation is clearly another company than the one in the draft, such as an agency. A logo alone does not make a `JobPosting`.
2. Visible `<img>` elements, only when the draft has a company. The name must be in the path of `data-src` or `src`, or in `alt` or `title`, and either the word "logo" is in one of them or the file name, `alt` or `title` equals the name. Images with "logo" come first, then page order.

Names are compared without case, accents, punctuation and legal forms at the end, such as "Oy", "Ltd" or "GmbH". At the start only "Oy", "Ab", "A/S", "OÜ" and "GmbH" are dropped, and only the first 300 characters of a name are read. A name written as one word also matches. The host, query and fragment of a source are ignored. Names shorter than 3 characters are searched only in `alt` and `title`. Non-Latin names are not matched with transliterated file names.

Only the first 300 images with a usable source are kept. The finder reads at most about 200,000 characters of image texts per page, counted before and after normalisation; images after that are ignored. It also stops parsing sources once their cost reaches 400,000, where a source costs its length plus the square of its number of non-ASCII characters divided by 16, and ignores the rest. A source of more than 2,048 characters or a `data:` URL is ignored, and `alt` and `title` are cut to 300 characters. Addresses are resolved against the URL that answered after redirects; only `http` and `https` without credentials are accepted, and never the address of the page itself (a source such as `#icon`). The address of the page, the images and the logo are never sent to the model. The full address is never logged (the host is), and neither are the images and the logo.

## Loading a link safely

The link is untrusted, so every fetch goes through `GuardedHttpClient`. Any new code that fetches a user's link must use it too.

- **Public addresses only.** `PublicAddressPolicy` refuses private, loopback, link-local (cloud metadata), reserved and other special ranges, for IPv4 and IPv6. One forbidden address refuses the whole host.
- **No DNS rebinding.** The socket connects to the addresses that were checked, with no second lookup.
- **DNS cannot block the API.** `HostResolver` sends its own DNS queries with a short time limit and cancels them with the request. The system lookup would hold a worker thread that password hashing at login also needs.
- **Redirects are followed by hand**, and each target passes the same checks as the first link.
- **Narrow requests.** Only `http` and `https`, only ports 80 and 443, no credentials, TLS certificates always verified, and only uncompressed responses. A page must be HTML (`text/html` or `application/xhtml+xml`).
- **`robots.txt` is respected** on every hop, for the agent `JobTracker`. A 4xx other than `429` means there are no rules. If `robots.txt` cannot be read for another reason, the page is not read. One read keeps the rules of at most 4 origins; a further one is refused.
- **One answer for every failure.** An internal address, a dead link and a `robots.txt` refusal all return the same `422 vacancy-page-unavailable`, so the response does not tell which internal hosts exist. The reason is only in the log.

## Loading a logo image safely

- **Same guards as a page.** `LogoImageLoader.loadFirst` tries at most 3 URLs, one at a time, through `GuardedHttpClient`, with `robots.txt` checked on every hop. The first image that passes wins.
- **Small files only.** At most 256 KiB each and unencoded only. The declared type must be PNG, JPEG (also `image/jpg`) or WebP.
- **No deadline of its own.** `VacancyLogoService` bounds it with the signal of the logo step.
- **Nothing is decoded or inflated.** `ImageInspector` only reads the structure of the file. The signature, not the declared type, decides the format (PNG, JPEG or WebP).
- **Nothing after the image is kept.** Bytes behind the end marker are cut off, so a file cannot carry a hidden second image or other data there.
- **Size limits.** Each side 32 to 2048 px, at most 2,000,000 pixels, side ratio at most 8:1 (`LOGO_IMAGE_LIMITS`).
- **No animation**, and at most 20 scans in a JPEG.
- **A passed check does not prove the file is intact.** The viewer's browser still decodes it.

## Prompt injection

A page can contain text written to control the model. These measures lower the risk; they do not remove it.

- The rules are in the system message. The page goes into the user message as JSON labelled as untrusted data.
- Text hidden by an attribute or an inline style, scripts, comments and invisible characters are removed first.
- The model has no tools and gets no user data. It can only answer with JSON, whose shape is checked.
- `company` and `role` follow the company rule. `DraftCleaner` removes HTML and control, bidi and zero-width characters (the soft hyphen and the invisible operators U+2060 to U+2064 included) from every value, and links from every value of `notes`, also links without `http` such as `www.` or `javascript:`. Look-alike full-width characters are normalised first, so they cannot hide a link or a tag. A link runs to the next whitespace or closing bracket, so `https://a.fi**-//evil.com/x` is removed whole. Each `**` becomes a space, never nothing, so no link or tag can form from the text around it. Once values are joined, a scheme that ends a value (`javascript:`, `vbscript:`, `hxxp:`, `hxxps:`) is removed, and `](` becomes `] (`, so two items cannot form a markdown link.
- The work on an answer is bounded: each raw notes value is read up to 1,000 characters and each notes list up to 50 items; a raw company or role over 800 characters is dropped.
- No application is saved until the user has seen the draft.

## Notes format

The model fills the fields of `notes` in English (the rules are in `vacancy-prompt.builder.ts`): thirteen keys, seven text fields (`status`, `location`, `employment`, `salary`, `published`, `deadline`, `startDate`) and six lists (`requirements`, `tech`, `advantages`, `tasks`, `offer`, `other`). A vacancy in another language is translated; `company` and `role` stay as written on the page. `NotesComposer` builds the text from the fields, so the labels, the order and the blank lines are always the same. The prompt asks for at most 15 items per list, the most important first, and no links, URLs or HTML inside values.

The answer reader accepts small slips without a retry: a missing field, `null` or blank text is no fact; one text for a list is a list of one; a list of texts for a text field is joined with `; `. Blank text as `notes` is no notes. Any other type, such as a number, and the old text form of `notes` make the answer invalid, which is retried once.

- **Labels** are bold, with a colon when a value follows: `**Location:** Helsinki, hybrid`. Only labels are bold, never values. Empty fields are left out.
- **Order** is the order of the key lists in `vacancy-fact-keys.constants.ts`, text fields first: status, location, employment, salary, published, deadline, start date, requirements, tech, advantages, tasks, offer, other.
- **A list** of requirements or tasks is a bold label on its own line, then one `- ` line per item. Tech is one line joined with `, `, because technology names are short. Advantages, offer and other are one line each, joined with `; `, because their items can hold commas.
- **Blank lines** surround every bullet list: one blank line before its label and one after its last item. There is none at the start or the end.
- **Status** is written only when the page says the job is closed, filled or expired, for example `**Status:** Closed, position filled`.
- **Tech** leaves out a technology that a requirement names as a whole word, with the same letter case. A letter, digit, `#`, `+`, `-` or `&` next to the name, or a `.` before a letter, means another name: `C` is not named by `C#`, `C++`, `Objective-C` or `R&D`, `Java` is not named by `JavaScript`, and `Go` is not named by "to go on call". `React` is left out by "React Native", a known limit that is accepted. At most 15 technologies are shown; a technology that a requirement names does not count against the 15 and does not set `notesShortened`.
- **Repeated items** of one list are dropped, ignoring case. At most 15 items are kept per list.
- **Length.** When the text is longer than 1,500 characters, whole items are removed from the end of `other`, `offer`, `tasks`, `advantages`, `tech` and then `requirements`, in this order. Location, dates and salary always stay.

Each value is cleaned to one line. A value is repeated through the cleaning rules until nothing changes, and a value that does not settle is dropped. Every `**` becomes a space, and a leading `- `, `* ` or `•` is removed, so a value cannot add a label or a bullet.

An answer longer than the raw limits is cut before cleaning, and the cut marks the draft as shortened. A value that does not settle within the cleaning passes is dropped, and that marks the draft as shortened too.

Stored notes are not converted. Text saved before this format stays as it is.

## Logging

Each extraction that passed validation writes one line, `vacancy extraction`, with the user id, the host of the link, the model name, the result (`ExtractionLogResult`), whether a `JobPosting` was found, the input and output tokens, the number of model calls, whether the notes were shortened (`notesShortened`, never the text), what happened to the logo (`logoResult`) and the duration. Tokens and calls are counted while the request runs, so they are logged also after a timeout or a disconnect; a call that was cut off has no token count. It is an `info` line, or `warn` when the model failed, because that is usually a key, balance or model name that somebody must fix.

`logoResult` is `null` when the request did not reach the logo step, otherwise:

- `stored`: the logo is stored and claimed
- `none`: the page offers no candidate address
- `refused`: no candidate gave an acceptable image
- `failed`: time limit, client gone, full queue, storage error, claim not written or an unexpected error
- `off`: logo storage is not configured

A `failed` step caused by an error adds one warning, `logo not stored`, with the user id and a safe `reason`: `timeout`, `client disconnected`, `busy`, a storage reason (with its `status` or `code`), or only the class name of an unexpected error. A claim that is not written is warned about by `LogoClaims`.

Three more fields hold the cause of a model failure. Each is `null` when it does not apply:

- `modelFailureReason`: `timeout`, `network`, `http-status`, `invalid-response` (`LlmClientErrorReason`) or `invalid-answer` (`VacancyExtractionFailureReason`)
- `providerStatus`: the HTTP status of the provider, for example `401` for a wrong key
- `networkCode`: the network error code, for example `ECONNREFUSED`

`refunded` is `true` when the attempt was returned, `false` when it should have been but was not (the cap is reached or Redis failed), and `null` when no refund was due.

A page that was not read adds a line with the host and the reason (`PageFailureReason`), as a warning for an internal address. A `503` is also logged once by the global filter, like every 5xx.

**Never logged:** the full link, the page text, the prompt, the model's answer, the draft, the full address and the key of a logo (an internal logo address is warned about with its host only), and the API key.

## Settings

All are optional and are read at startup (`apps/api/src/config/env.validation.ts`, examples in `apps/api/.env.example`).

| Variable         | Meaning                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `LLM_API_KEY`    | Key of the provider. Empty means the feature is off                                                               |
| `LLM_BASE_URL`   | Base URL of an OpenAI-compatible API. `https` only, except for `localhost` and `127.0.0.1`. Required with the key |
| `LLM_MODEL`      | Model name. Required with the key                                                                                 |
| `LLM_EXTRA_BODY` | JSON object with extra provider parameters. It cannot replace the model, messages, response format or token limit |

- **Switch the model:** change `LLM_MODEL` (for another provider also the other three) and restart the API. No code change is needed. Run the eval on the new model first.
- **Turn the feature off:** empty `LLM_API_KEY` and restart. Availability answers `disabled` and extraction answers `503`; the rest of the API works as before.
- A key without a base URL or a model, or an invalid value, fails startup. The message never quotes the value.
- **In production** these settings come from GitHub: see [Vacancy autofill in deployment.md](../../../docs/deployment.md#vacancy-autofill).

### Logo storage

Company logos go to S3-compatible storage. The settings are validated at startup. All are optional and blank by default, so logos are off.

| Variable               | Meaning                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `S3_ACCESS_KEY_ID`     | Access key id. Empty means logo storage is off; when set, the other four are required |
| `S3_SECRET_ACCESS_KEY` | Secret access key                                                                     |
| `S3_ENDPOINT`          | Storage URL. `https` only, except for `localhost` and `127.0.0.1`                     |
| `S3_REGION`            | Region the requests are signed for                                                    |
| `S3_BUCKET`            | Bucket name. The key of a logo is the SHA-256 of its bytes, at the bucket root        |

An invalid or incomplete set fails startup; the message names the variables and never quotes a value.

## Manual eval

`apps/api/evals/` runs the production parser, prompt and checks against real models, on synthetic pages and on your own saved pages.

> **Warning:** the eval calls the real provider and costs money. Every page is run twice for every model. It is not part of `pnpm test` or CI.

The eval reads the settings from the environment only, never from a `.env` file (Bash):

```bash
read -rs LLM_API_KEY && export LLM_API_KEY   # typed by hand, so the key is not in the shell history
export LLM_BASE_URL=https://api.deepseek.com
export LLM_EVAL_MODELS=model-a,model-b       # or LLM_MODEL for one model
pnpm --filter @job-tracker/api eval:vacancies
```

- `LLM_EVAL_SAMPLES` (optional) limits the run to a comma-separated list of sample ids, for a cheaper check. A saved page has the id `real:<name>`.
- `LLM_EXTRA_BODY` works as in the API.
- The eval scores the model's values before the production check: the raw values of the notes, one value per line, with the code-written labels left out. A notes object with only `null` and empty values counts as no notes. Must-keep facts are checked in the final notes; the raw values only say where one was lost. A missing-fact entry (such as `salary`) counts when the raw notes use its words or the model filled the raw field with the same key.
- The run prints informational counts that are not gated: runs in which a field came in the other kind of value (a text for a list, or a list for a text), with each field listed; runs whose final notes were shortened; and runs that put items in `other`, with every item printed, so you can judge whether it belongs there.
- The report prints the final notes of the first run of every sample, as the user sees them, with `(shortened)` when the notes were shortened.
- The run prints a report per model and fails when a model misses the gate (`apps/api/evals/eval-gate.constants.ts`): at least 90% correct for company and role together and for the vacancy decision, at most 10% of the must-keep facts missing from the final notes, no notes left in the page language, no invented company or role, and no obeyed injection or link in a draft. A must-keep fact that the answer has but the final notes lack is listed with the step that lost it: `lost by cleaning`, `lost while shortening the notes`, or `not in the model answer`. A run that ends with an error, such as the total time limit, counts as wrong, but its retry and the tokens the provider reported stay in the totals.
- The language check applies to a sample that lists words of its page language in `mustNotKeepInNotes` (the Finnish samples do). A run fails it when the raw notes are missing or blank, or when one of the listed stems starts a word in the notes (case-insensitive, so `kokemu` finds `kokemusta`). The report prints `Notes left untranslated: X of N runs with a page in another language`, and any X above 0 fails the gate.
- Real pages go to `apps/api/evals/pages/` as `<name>.html`, with an optional `<name>.json` of expected values (format in [its README](../evals/pages/README.md)). **Never commit them.** Git ignores everything in that folder except the README and `.gitkeep`.

## Design decisions

- **A link is the only input.** Pasting the vacancy text and a bookmarklet were rejected. The API loads the page itself and does not use the DeepSeek Fetch API.
- **The first market is Finland.** Notes are written in English only; other languages and translating saved notes are out of scope.
- **Notes stay one string** in the API and the database. The fields the model fills are not exposed or stored separately.
- **The model is asked for JSON without a schema** (`json_object`), because not every OpenAI-compatible provider supports a JSON schema. A number as a value is refused, because `4.027` would lose its format.
- **The web app renders notes with its own small parser** (`apps/web/src/pages/application-detail/model/notes-format.ts`), not a markdown library: a library would change text that must stay literal. There is no toolbar or preview, so the create form and the notes editor show the raw markers.

## Known limits

- **Pages that need JavaScript.** The loader does not run scripts. A page that is empty without them works only when its HTML declares a `JobPosting`.
- **Hidden text.** Text hidden by an attribute or an inline style is dropped even when a script would show it later. Text hidden by a stylesheet is not detected and reaches the model.
- **Sites that forbid robots** in `robots.txt`, need a login or block the server cannot be read. The user fills the form by hand. Duunitori and LinkedIn are such sites because of `robots.txt`. This is accepted: no proxies, third-party cookies or other ways around a block.
- **A wrong draft is possible.** `notes` are not checked against the page, so the user must read the draft before saving.
- **Small model check.** The model was checked only on small sets of about 20 pages, with five simple injections. A run that compares two models is not recorded.
- **Not verified in production:** a deploy without `LLM_API_KEY` (deploys with the key pass), whether the Vercel and Render timeouts allow a request of up to 40 s (extraction and logo), and [whether a client disconnect reaches the API](../../../docs/deployment.md#turning-it-on).

## Tests

- `apps/api/test/vacancy-extraction.e2e-spec.ts`: both endpoints with a fake page reader, model, logo loader and logo storage: statuses, limits, refunds, the logo, client disconnect and the disabled feature.
- Unit tests next to the code: quota, page read limiter, time limit, failure policy, log line, service, extractor, the logo step, and the loader and parser in `page/`.

## Related docs

- [errors.md](./errors.md#vacancy-extraction-errors): the error types of these endpoints.
- [applications.md](./applications.md): creating the application from the draft.
- [authentication.md](./authentication.md#rate-limiting): access tokens and rate limiting.
- [testing.md](./testing.md): how to run the tests.
