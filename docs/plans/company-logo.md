# Plan: company logo on vacancy autofill

> - **Status:** in progress. Logos are on in production.
>   - **Merged:** Phase A ([#80](https://github.com/jango81/job-tracker/pull/80)), Phase B ([#81](https://github.com/jango81/job-tracker/pull/81)) and Phase S ([#82](https://github.com/jango81/job-tracker/pull/82)). The smoke check after the deploy passed.
>   - **Measured:** Phase 0 (see "Result" in Phase 0).
>   - **Ready, not merged:** Phase C, on its branch `feature/web-company-logos`. It waits for the pull request and merge.
>   - **Not started:** Phase D.
> - **Size:** 4 pull requests, 16 steps (one commit each), plus one manual production setup. Two new API dependencies, one migration, six environment variables. Phase D is not counted: its steps are not planned yet.
> - **Base:** `main` at `393e111`. Context: [vacancy-autofill.md](./vacancy-autofill.md), [vacancy-extraction.md](../../apps/api/docs/vacancy-extraction.md), [applications.md](../../apps/api/docs/applications.md), [deployment.md](../deployment.md).

The plan comes from reading the code; no tests were run. New files are marked "(new)".

## Before starting

- Read `CLAUDE.md`, `docs/git-workflow.md` and `docs/agent-workflows.md`. The main session edits no files; subagents write, the main session checks and commits.
- If `graphify-out/graph.json` exists, run `graphify query "<question>"` before the first grep or source read, and `graphify update .` after code changes. Put this in every subagent prompt.
- Never push, merge or tag unless the user asks. Never start `qa-tester` on your own.
- Never read, print or ask for `LLM_API_KEY` or the storage credentials, and never open `.env` files.
- Creating the production bucket and credentials needs the user's explicit approval at that moment. Approving this plan is not enough.

## Overview

When autofill reads a vacancy, the API also takes the employer's logo from the page's `JobPosting`, checks that it belongs to the company in the draft, and shrinks it to a small WebP. The logo comes back as an image inside the autofill answer. When the user saves the application, the file goes to object storage and the application keeps its key. The board, detail page and mobile search then load it directly from storage. If anything about the logo fails, the initials stay.

## Decisions of the user

| Topic      | Decision                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| Storage    | Neon Object Storage in production, SeaweedFS in Docker locally and in CI. Same client code; only env differs     |
| Database   | One nullable column, `applications.logo_key`. No logo table and no image endpoint                                |
| Key        | SHA-256 hex of the stored WebP. The object is `<hash>.webp`                                                      |
| Access     | Bucket `company-logos` is public for reading. Browsers load it directly, without auth                            |
| Traffic    | The bucket has its own Neon project, separate from the database. The CSP allows its address; no Vercel rewrite   |
| Hand-off   | The logo waits in Redis for 24 h; create sends `logoDraftId`                                                     |
| Images     | `sharp` re-encodes to WebP. SVG is refused in v1                                                                 |
| Name edits | The logo stays while the new company name matches the current one, otherwise it is dropped                       |
| Form       | 48 px tile under the Company field with a "Remove logo" button. No mockup: built from the existing UI kit        |
| Sources    | `JobPosting` logo first, then an `<img>` of the page that names the company (Phase D). No rules for single sites |

**Why the key is a hash:** the same image always gets the same name, so ten applications at one company share one file, and repeating an upload is harmless. The database stores no URL, so a new storage address needs no data change.

**Why a separate project:** on the Free plan the 5 GB of monthly traffic is [per project](https://neon.com/docs/introduction/plans#public-network-transfer), shared by its PostgreSQL, Object Storage and Functions. When it runs out, Neon suspends the project's compute and answers HTTP requests with `402` until the next billing period or an upgrade. Other projects are not affected. Anyone who knows a logo URL can download it in a loop, and at 5 KB per logo about a million requests use up the month. In a separate project that costs only the logos, never the database.

## Requirements

- A logo problem never fails an extraction, a save or a health check, and never changes quota or refunds.
- Every fetch of a page's link goes through `GuardedHttpClient` and respects `robots.txt`.
- Only the user who ran the extraction can attach its waiting logo.
- With no storage configured, logos are off and everything else works as today.
- Old and new versions of the web app and API work together, because either can go live first (`docs/deployment.md`).

## Design

### 1. Finding the correct logo

- `JobPostingReader` also reads `hiringOrganization.logo`: a string, an `ImageObject` (`contentUrl`, then `url`), or the first array item. A posting that has only a logo still counts as empty, otherwise an attempt would be charged for it.
- Relative links are resolved against the final page URL. `GuardedResponse.url` has it; `VacancyPage` must expose it.
- **Match rule (`CompanyNameMatcher`):** normalise like `DraftGrounder.normalize` (moved to a shared class) and drop legal forms (Oy, Oyj, Ab, Ltd, GmbH, Inc and similar) at the end of the name, and at the start only Oy and AB. The last remaining word is never dropped, so SAS matches SAS. Names match when they are equal or one is the leading words of the other. An empty name, or one longer than 200 characters, never matches.
- The name is compared with the final `draft.company`, because a posting may name a recruiting agency.
- Never use `og:image`, or the icon of a job board or hiring platform.

### 2. Timing

In `VacancyExtractionPipeline.run` the logo load starts after `charge`, in parallel with the model call. It has its own 4 s limit (`DeadlineRunner`), returns `null` on any failure, and is aborted when the extraction throws. It is skipped when storage is off.

Accepted edge case: if the draft arrives in the last seconds of the 35 s limit while the logo is still loading, the request can time out.

### 3. Image safety

- Download at most 512 KB. Accept PNG, JPEG, WebP and GIF (first frame). The decoder decides the type, not the header; unused `sharp` loaders are blocked.
- At most about 4 million input pixels, one thread, cache off. Output fits in 128x128, is not enlarged, has no metadata, and is at most 32 KB. The largest avatar today is 56 px.
- Images are processed one at a time.
- A JPEG with more than 100 scans is refused, because the time limit cannot stop the decoder while it reads them.
- PNG chunks that the picture does not need are removed before decoding, because compressed text could take up to 2 GB of memory.
- SVG and ICO are refused. Phase 0 counts how often they appear.

### 4. Saving

1. Extract stores the WebP in Redis under `logo-draft:v1:{userId}:{draftId}` for 24 h. The user id in the key is the ownership check.
2. `ApplicationsService.create` reads the draft and uploads it **before** the database transaction, with a 3 s limit in total.
3. If the upload succeeds, `logo_key` is written with the new row. A missing, expired or foreign draft, a Redis error or a storage error saves the application without a logo and logs a warning.

The upload is safe to repeat, and the draft is not deleted on use, so a retried save works. Unused files can remain after a failed save, a deleted application or a removed logo. This is accepted: files are at most 32 KB and new ones are limited by the 300 extractions a day. No cleanup job in v1.

The "saves nothing" contract becomes: "Saves nothing in the database or in storage. The logo is kept for 24 hours so that it can be attached on save."

### 5. Data model

`applications.logo_key char(64) NULL`, with a check `logo_key ~ '^[0-9a-f]{64}$'`. This is the same type as `sessions.refresh_token_hash`. The migration only adds a column, so the old API keeps working. No index, because nothing filters by it.

### 6. API changes

| Endpoint                                     | Change                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `POST /api/v1/applications/extract`          | Adds `logo: { draftId, dataUrl } \| null`                               |
| `POST /api/v1/applications`                  | Accepts optional `logoDraftId` (UUID)                                   |
| `PATCH /api/v1/applications/:id`             | Accepts `logoUrl: null` only, which removes the logo. A string is `400` |
| Application, detail and board card responses | Add `logoUrl: string \| null`                                           |

- **`logoUrl`, not `logoKey`:** the web app then needs no storage setting, and the address has one owner. `logoUrl` is `null` when storage is off, even if a key is stored.
- `PATCH` with `null` follows the existing rule that `null` clears a nullable field.
- On `PATCH` the server also clears the logo when the new company name no longer matches. This needs one extra owned read, only when `company` is in the body. The comparison is only with the current name, so Acme Bank -> Acme -> Acme Foods keeps the old logo. The user accepted this.

### 7. Object storage client

- **Choice: `@aws-sdk/client-s3`** (3.1199.0, Apache-2.0, Node 20 or newer, modified 2026-12-29). It is the official client and handles signing, retries and errors. Known vulnerabilities: not verified.
- **Rejected:** `aws4fetch` (MIT, no dependencies, last modified August 2024) and `s3mini` (1.0.3, MIT, no dependencies). Both are much smaller, but one is old and the other young. If the AWS client causes trouble, `aws4fetch` is the fallback: we need only one operation, and it stays behind `LogoStorage`.
- **Settings:** `forcePathStyle: true`, explicit credentials so the default lookup chain never runs, at most 2 tries inside the 3 s limit.
- **Checksums:** newer versions add a checksum to every upload by default, which some S3-compatible services reject. Set `requestChecksumCalculation` and `responseChecksumValidation` to `WHEN_REQUIRED`, and test against both SeaweedFS and Neon.
- **Upload:** `PutObject` with `Content-Type: image/webp` and `Cache-Control: public, max-age=31536000, immutable`. No ACL header; access is a bucket setting.
- `LogoStorage` is an abstract class and DI token with `isConfigured`, like `LlmClient`.

### 8. Environment variables

| Variable               | Local example                         | Production source   |
| ---------------------- | ------------------------------------- | ------------------- |
| `S3_ENDPOINT`          | `http://localhost:8333`               | literal in `ci.yml` |
| `S3_REGION`            | `us-east-1`                           | literal in `ci.yml` |
| `S3_BUCKET`            | `company-logos`                       | literal in `ci.yml` |
| `S3_PUBLIC_URL`        | `http://localhost:8333/company-logos` | literal in `ci.yml` |
| `S3_ACCESS_KEY_ID`     | own local value                       | GitHub secret       |
| `S3_SECRET_ACCESS_KEY` | own local value                       | GitHub secret       |

- **On or off:** no credentials means logos are off. If either credential is set, all six are required, otherwise startup fails. The four literals without credentials are allowed, the same as `LLM_BASE_URL` without a key, so `ci.yml` can always send them.
- **URL rules:** both must be `https`. `S3_PUBLIC_URL` may use `http` only for `localhost` and `127.0.0.1`. `S3_ENDPOINT` may also use `http` for a host name without a dot, because inside Compose the API calls `http://seaweedfs:8333` in production mode. `S3_ENDPOINT` accepts no path. The shared `HttpsOrLoopbackUrlRule` stays unchanged.
- `S3_PUBLIC_URL` includes the bucket. The API appends `/<hash>.webp`; trailing slashes are removed.
- Real hosts are not written in this document. The production address becomes public anyway through the CSP.

### 9. Local and CI storage

- MinIO was archived in February 2026, so it is not used. SeaweedFS runs fully locally: files stay in a Docker volume, and in memory for the e2e stack.
- `docker-compose.yml`: a `seaweedfs` service with a named volume, pinned by digest and hardened like the others. `docker-compose.override.yml` publishes port 8333 on `127.0.0.1`; `S3_PORT` changes it. `docker-compose.e2e.yml` uses port 18333 and `tmpfs`.
- Compose gives the service local default credentials, so an older `.env` without `S3_*` still starts. The API then has logos off.
- `weed mini` creates the key and the bucket on start from `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `S3_BUCKET`, and `docker/seaweedfs/s3.json` lets anyone read files in `company-logos` without credentials.

### 10. Frontend

- `CompanyAvatar` in `entities/application/ui`: the image when there is a `logoUrl`, initials otherwise and on `onError`. Decorative, `loading="lazy"`, white tile behind the image. Used in `ApplicationCard`, `ApplicationHeader` and `ApplicationMatch`; contact avatars do not change.
- **The form derives, it does not track.** It keeps the draft's `{ draftId, dataUrl, company }` and shows and sends the logo only while the Company field matches (`model/company-match.ts`, the same rule as the API). `model/use-company-logo.ts` decides which logo applies, and `CompanyLogoPreview` shows it with `CompanyAvatar`. Typing, "Use this" and "Keep mine" then need no extra logic. Undo restores the previous logo from the existing snapshot, and the existing `isStale()` checks cover late answers.
- "Remove logo" clears it in the create form and sends `logoUrl: null` in the edit form.
- **Compatibility:** `logoUrl` is parsed as an `http(s)` URL or `null`, and a missing or bad value becomes `null`, so a decorative field cannot break the whole board. The API rejects unknown fields, so the web sends `logoDraftId` or `logoUrl` only after the API supplied a logo.

### 11. Content Security Policy

- `img-src` in `apps/web/vercel.json` is `'self' data: https://<storage-host>/company-logos/`, limited to the bucket path. The autofill preview works with `'self' data:`; saved logos need the storage address.
- The file is static, so the address is a literal. A test compares it with `S3_PUBLIC_URL` in `ci.yml`, so the two cannot drift apart.
- The change ships in Phase S, before the web code of Phase C.
- `vite dev` has no CSP, so local SeaweedFS works there. `vite preview` uses the production CSP and blocks local logos; Playwright therefore serves a stubbed image at the production address.

## Phases

After each step run lint, typecheck and tests of the touched app.

### Phase 0. Measure (no branch, no commit)

A throwaway script outside the repository, run on the user's links. Count how many pages have a `JobPosting`, a logo, a matching name and a loadable image, and in which format.

**Gate:** if fewer than about half give a usable logo, show the numbers to the user and decide on Phase D or SVG before Phase C.

**Result (2026-12-30):** 13 links, 7 readable pages, 3 usable logos (PNG and JPEG, no SVG). This is below the gate. The other 6 pages refuse robots or answer `403`, so more logo sources would not help them.

### Phase A. Storage: `feature/api-logo-storage` (merged)

1. **Local storage** (`devops-engineer`)
   - First a spike without a commit. It must show: credentials work, the bucket exists after a clean start, upload without credentials fails, download without credentials works, and `Content-Type` and `Cache-Control` come back. If `weed mini` cannot do this, use `weed server` with an S3 config file.
   - Files: `docker-compose.yml`, `docker-compose.override.yml`, `docker-compose.e2e.yml`, `Makefile` (`infra`), `docs/local-development.md`, `README.md`.
   - Risk: High. Commit: `chore: run local object storage in docker compose`
2. **Settings** (`backend-developer`; `frontend-developer` for `apps/e2e`)
   - Files: `apps/api/src/config/env.validation.ts` and spec, new validators in `config/validators/`, `apps/api/.env.example`, the `api` service in `docker-compose.yml`, `apps/api/vitest.config.e2e.ts`, `apps/e2e/support/e2e-env.ts` (blank values).
   - All in one commit, because `e2e-env.test.ts` fails when a variable is missing.
   - Risk: Low. Commit: `feat(api): add optional logo storage settings`
3. **Storage client**
   - Files: `apps/api/src/company-logos/` (new): `company-logos.module.ts`, `logo-storage.ts`, `s3-logo-storage.ts`, `logo-url.builder.ts`; `apps/api/test/logo-storage.e2e-spec.ts` (new); `apps/api/package.json`, `pnpm-lock.yaml`, `.github/workflows/ci.yml` (test settings), `apps/api/docs/testing.md`.
   - E2E tests accept only a loopback endpoint, so a developer's production values can never receive test files.
   - Risk: Medium. Commit: `feat(api): store logo files in object storage`
4. **Image normaliser**
   - Files: `company-logos/logo-image.normalizer.ts` (new) and spec, `apps/api/package.json`, `pnpm-lock.yaml`.
   - `sharp` 0.35.6: Apache-2.0, prebuilt musl binary, no install script. Its libvips binary is LGPL-3.0-or-later and adds about 18 MB. Known vulnerabilities: not verified.
   - Risk: High, native code reads untrusted input. Commit: `feat(api): normalise logo images with sharp`
5. **Check the image** (`devops-engineer`, `.github/workflows/ci.yml`)
   - In the `docker` job, which blocks the deploy, load the built image and convert a tiny picture with `sharp` inside it.
   - Risk: Medium. Commit: `chore: check that sharp works in the api image`
6. **Column and responses**
   - Files: `apps/api/src/database/migrations/<timestamp>-AddApplicationLogoKey.ts` (new), `apps/api/src/applications/entities/application.entity.ts`, `apps/api/src/applications/entities/application.constraints.ts`, `apps/api/src/applications/dto/application-response.dto.ts`, `apps/api/src/applications/mappers/application.mapper.ts`, `apps/api/src/board/dto/board-card.dto.ts`, `apps/api/src/board/board.service.ts` (add to `select`), `apps/api/src/board/mappers/board.mapper.ts`, `docs/data-model.md`, `apps/api/docs/applications.md`, `apps/api/docs/board.md`.
   - Both mappers get `LogoUrlBuilder`, so their specs change how they build the mapper, not what they assert.
   - Risk: Medium. Commit: `feat(api): return the logo link of applications`

Review: `code-reviewer`, `security-reviewer` (including both dependencies).

### Phase B. Autofill and saving: `feature/api-autofill-logo` (merged)

1. **Read the logo link**
   - Files in `vacancy-extraction/`: `page/job-posting.reader.ts`, `page/vacancy-page-parser.ts`, `page/http-vacancy-page-reader.ts`, `interfaces/job-posting.interface.ts`, `interfaces/vacancy-page.interface.ts`; `apps/api/test/builders/vacancy-page.builder.ts`, eval samples if the types require it.
   - Test that the link never enters the model prompt.
   - Risk: Low. Commit: `feat(api): read the employer logo link from job postings`
2. **Name matcher**
   - Files: `apps/api/src/common/utils/` (new normaliser and `company-name-matcher.ts`), `extractor/draft-grounder.ts`. Its tests must pass unchanged.
   - Risk: Medium. Commit: `feat(api): match company names without legal forms`
3. **Safe loader**
   - Files: `vacancy-extraction/page/company-logo-loader.ts` (new), `page/vacancy-page.module.ts`. Uses `GuardedHttpClient` and `RobotsPolicy`.
   - Risk: High. Commit: `feat(api): load logo images through the guarded client`
4. **Return the logo with the draft**
   - Files: `company-logos/logo-draft.store.ts` (new), `vacancy-extraction/vacancy-logo-finder.ts` (new), `vacancy-extraction-pipeline.ts`, `vacancy-extraction.module.ts`, `vacancy-extraction-record.ts`, `vacancy-extraction-logger.ts`, response DTO and mapper, `apps/api/docs/vacancy-extraction.md`.
   - Log one `logoResult`: `ready`, `off`, `none`, `name-mismatch`, `not-loaded`, `bad-image` or `not-staged`. Never log the link.
   - Risk: Medium. Commit: `feat(api): return the company logo with the vacancy draft`
5. **Attach, remove and clear**
   - Files: `applications.service.ts`, `applications.module.ts`, `create-application.dto.ts`, `update-application.dto.ts` (omit `logoDraftId`, add `logoUrl`), `application.mapper.ts`, `interfaces/application-changes.interface.ts`, `interfaces/new-application-values.interface.ts` (if the service does not set the key separately), `apps/api/docs/applications.md`.
   - Risk: Medium. Commit: `feat(api): save the company logo with an application`

Review: `code-reviewer`, `security-reviewer`.

### Phase S. Production setup: `chore/logo-storage-deploy` (merged in [#82](https://github.com/jango81/job-tracker/pull/82); logos on in production)

**Manual part, done by the user. All steps are done:**

1. **Done.** Create a new Free project, only for logos, in `aws-eu-central-1` (Frankfurt, the same city as the API on Render).
2. **Done.** Create the bucket `company-logos` on its default branch with public read. **The access level cannot be changed later.**
3. **Done.** Create a credential for that branch with only `storage:write` and no expiry date, because an expired one silently stops new logos.
4. **Done.** The user runs the storage client's check against the real bucket with one small test file. The e2e guard forbids non-local storage, so this is a separate manual command. It must show the upload, a download without credentials, and both headers. This is where checksum problems would appear.
   - Access without credentials was checked on 2026-12-30: listing objects, listing buckets and an upload answer `403`, a missing file `404`. So `public_read` does not open listing.
   - The check with the real credential passed on 2026-12-30. The API's own `S3LogoStorage` uploaded a WebP, and a download without credentials gave `200`, `image/webp`, `public, max-age=31536000, immutable` and the same bytes. The test file was deleted.
5. **Done.** The user sets `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` with `gh secret set <NAME> --env production`. Values never go into chat.

**Commits:**

1. **Deploy settings** (`devops-engineer`)
   - Files: `.github/workflows/ci.yml` (preflight and deploy), `.github/scripts/deploy-preflight.sh` (both credentials or neither), `.github/scripts/render-env-vars.sh` (all six are required once a credential is set, otherwise optional; one "Company logos: on/off" line), `docs/deployment.md`.
   - `render-env-vars.sh` replaces the whole list, so a missing name is deleted on Render.
   - Risk: Medium. Commit: `chore: pass the logo storage settings to the api`
2. **CSP** (`frontend-developer`)
   - Files: `apps/web/vercel.json`, `apps/web/test/hosting/vercel-config.test.ts`, `turbo.json` (`ci.yml` as an input of the web tests, so a cached result is not reused).
   - The exact `img-src` assertion changes on purpose. `hosting.spec.ts` reads the file, so it needs no change.
   - Risk: Medium. Commit: `chore(web): allow company logos in the CSP`

`docs/deployment.md` gets a "Company logos" section: turning it on and off, replacing the credential, the traffic limit of the logo project, and what a new Neon project or branch changes (`S3_ENDPOINT`, `S3_PUBLIC_URL`, CSP, files not moved).

**Smoke check after the deploy**, added to the same document:

- Autofill a real link, save it, and open the `logoUrl` from the response: `200`, `image/webp`, a year-long cache.
- An upload without credentials is refused.
- After Phase C the browser console shows no CSP errors.

Review: `security-reviewer`, `code-reviewer`, `fsd-reviewer`.

### Phase C. Web: `feature/web-company-logos` (ready, not merged)

Needs Phase S, which is already live.

1. **Show saved logos**
   - Files in `apps/web/src`: `entities/application/ui/CompanyAvatar.tsx` and CSS (new), `ApplicationCard.tsx`, `api/logo-url.schema.ts` (new), `api/application.schema.ts`, `api/board.schema.ts`, `index.ts`, `pages/application-detail/ui/ApplicationHeader.tsx`, `widgets/app-shell/ui/mobile-search/ApplicationMatch.tsx`.
   - Risk: Low. Commit: `feat(web): show company logos on cards and details`
2. **Preview and save from autofill, remove when editing**
   - Files: `entities/application/api/vacancy-extraction.schema.ts`; in `pages/application-form`: `model/use-vacancy-autofill.ts`, `model/application-form-values.ts`, `model/company-match.ts` (new), `model/use-company-logo.ts` (new), `ui/CompanyLogoPreview.tsx` (new), `ui/ApplicationForm.tsx`; `docs/frontend.md`.
   - Risk: Medium. Commit: `feat(web): preview, save and remove company logos`
3. **E2E**
   - Files: `apps/e2e/specs/company-logo.spec.ts` (new), `apps/e2e/support/company-logos.ts` (new), `apps/e2e/specs/vacancy-autofill.spec.ts`, `apps/e2e/support/extraction.ts`, `apps/e2e/docs/e2e.md`.
   - Risk: Low. Commit: `test(e2e): cover company logos under the production CSP`

Review: `code-reviewer`, `fsd-reviewer`, `security-reviewer`.

### Phase D. Logo from the page's images

Used only when the posting has no usable logo. Plan the steps in detail before starting.

- **Rule:** take an `<img>` when `data-src`, `src`, `alt` or `title` contains the company name of the draft as whole words. For links, only the decoded path counts, without the host and the query. The same rule applies to every site.
- **Loading:** the image goes through `GuardedHttpClient`, `robots.txt` and the image normaliser, like the posting's logo.
- **Measured on the Phase 0 pages:** one correct image on 4 of the 7 readable pages, one of them without a `JobPosting` logo, and no wrong image. The sample is small.
- **To decide in the detailed plan:** which image wins when several match, and how to refuse photos and banners whose text names the company.
- **Rejected:** the employer's own site (several extra requests) and logo.dev (a key, and company names sent to another service).

## Testing

- **Unit, API**
  - Settings: off without credentials, literals alone allowed, one credential alone refused, `http` rules for both URLs, no value in any message.
  - All logo shapes in JSON-LD; relative links; a posting with only a logo.
  - Matcher: "Acme Oy" and "Acme" match; agency and employer do not; empty names do not.
  - Normaliser: wrong type under an image header, SVG, truncated file, too many pixels, animated GIF.
  - Pipeline: a failed or slow logo still returns the draft, with quota unchanged; storage off means no logo request.
- **Loader, local servers:** redirect to an internal address, `robots.txt` refusal, wrong type, body too large.
- **API e2e (real PostgreSQL, Redis and SeaweedFS; fake page, model and logo loader)**
  - Upload, then download without credentials with the right headers. Uploading the same image twice gives one key.
  - Extract, create, board and detail return the same `logoUrl`.
  - Another user's `logoDraftId`, an expired one, and an unreachable storage all save without a logo.
  - `PATCH` on another user's application is `404` and changes nothing. `logoUrl` with a string is `400`.
  - A different company clears the logo; "Acme Oy" to "Acme" keeps it.
  - The number of board queries is unchanged, and health stays `200` without storage.
- **Web (MSW)**
  - Initials on an image error. Missing or malformed `logoUrl` still shows the board.
  - The preview appears, hides on another company, returns with "Use this", and is restored by Undo.
  - The body has `logoDraftId` only while the preview shows.
- **Playwright:** storage stays off in the e2e API. A stubbed draft shows its preview; a stubbed board card with a logo at the production address renders, and the shared fixture reports no CSP violation.

## Risks and mitigations

- **The logo project runs out of traffic.** New logos are not saved and uncached ones show initials until the next billing period; the database is not affected. Mitigation: a separate project, small files, year-long browser cache, usage watched in Neon.
- **Neon supports only part of the S3 API.** Mitigation: one simple operation, path-style addresses, checksums only when required, the check in Phase S.
- **SeaweedFS behaves differently from Neon.** Mitigation: CI proves our code, the Phase S check proves production.
- **The Neon project or branch of the bucket changes.** The address changes and files stay behind. Mitigation: documented steps; the test keeps CSP and settings together.
- **A database restore does not restore files.** A missing file shows initials.
- **`sharp`: a decoder vulnerability, a memory peak, or a failed start on Alpine.** Mitigation: limits, allowed formats only, the check in step A5, the image scan. Memory on Render is not measured.
- **A wrong or offensive logo on a hostile page.** It reaches only the user who autofilled that page, who sees it before saving and can remove it. Files are never looked up by company name, so one user cannot change another's logo.
- **A takedown request.** Mitigation: delete the file; cards return to initials. Browsers that cached it may keep it for up to a year.
- **Re-running an old `main` run** deletes the `S3_*` values from Render. Logos turn off, keys stay, and the next deploy restores them.

## Left out on purpose

A logo table, an image endpoint, a lookup cache by link or company, cleanup of unused files, a storage health check, manual upload, a dark-mode variant, SVG and ICO, and logos for existing applications.

## Done when

- [ ] Autofill on a page with a matching `JobPosting` logo shows it in the form. After saving it appears on the board, detail page and mobile search in production, without CSP errors.
- [ ] Any logo or storage failure leaves autofill, quota and saving as today.
- [ ] Without `S3_*` credentials the API starts and the initials show.
- [ ] The same image in two applications gives one stored file.
- [ ] No logo appears when the posting names another organization than the draft.
- [x] `sharp` runs in the production image, and the storage client is proven against Neon.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, the API e2e tests and Playwright pass.
- [ ] `vacancy-extraction.md`, `applications.md`, `board.md`, `testing.md`, `data-model.md`, `frontend.md`, `local-development.md`, `deployment.md`, `README.md` and `.env.example` are up to date.
