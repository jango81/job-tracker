# Plan: company logo from a vacancy page

> **Status:** approved on 2026-12-30. Step 0 (this document) done, steps 1-3 started.

## Overview

During link autofill the API finds the company logo on the page it has already read. It downloads a small raster image through the guarded client, checks it **without decoding it**, and stores the original bytes in S3-compatible storage. The form shows the logo, the user can remove it, and saving attaches it to the application. Board, detail page and mobile search show it, with today's initials as the fallback.

Feature branch: `feature/vacancy-logo` (exact name checked: free locally and on origin). Part branches: `feature/vacancy-logo-<step>`.

## Requirements

- Look at `hiringOrganization.logo` first, then `<img>` tags matched by company name in `data-src`, `src`, `alt`, `title`. No per-site rules.
- A logo problem never fails autofill, never changes the quota and never blocks saving.
- No page or image can exhaust memory, CPU or time on a 512 MB instance.
- A user can attach only a logo found by their own autofill, and can never overwrite a stored one.

## Decisions

| Question               | Decision                                                                                                                                                                | Rejected                                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decode on the server?  | **No.** Check signature and header, store the original bytes. Nothing is expanded, so there is no native memory, no decoder threads and nothing that cannot be stopped. | `sharp` re-encoding: smaller, clean files, but it runs the risky decoder on the weakest machine                                                                                           |
| When to fetch          | After the model has answered, with its own 5 s budget **outside** the 35 s extraction limit. Worst case 40 s; the web waits 45 s.                                       | Inside the 35 s: a slow image could turn a good draft into a 503. After saving: reads the page again, no preview                                                                          |
| When to store          | Right after the check, before the draft is returned                                                                                                                     | Holding bytes in Redis, or sending them through the browser (that becomes an open upload endpoint)                                                                                        |
| Unattached images      | Kept. The key is a content hash, so the same logo is stored once.                                                                                                       | A cleanup job: a deletion race on shared objects, too much for v1                                                                                                                         |
| Object key             | SHA-256 of the bytes, 64 lowercase hex, at the bucket root. Type and `immutable` cache header are object metadata.                                                      | Per-user random key: duplicates, and needs deletion                                                                                                                                       |
| How the web gets it    | Same-origin `/logos/<key>`, a Vercel rewrite to the public bucket. CSP stays `img-src 'self' data:`; Vercel's CDN can absorb repeat reads.                              | Direct bucket link: CSP must name the host, all reads count as Neon egress. Presigned: new URL each time, no caching. Via API: Render bandwidth, and `<img>` cannot send the Bearer token |
| Ownership              | Autofill writes a Redis claim `logo:claim:v1:<userId>:<key>` for 24 h. Create attaches only a claimed key; otherwise it saves without a logo.                           | Trusting any key: low impact (public images), but breaks the rule                                                                                                                         |
| Which company name     | The draft's company. The `JobPosting` logo is used only if its organisation matches the draft, or either name is missing. Otherwise it is probably an agency's logo.    | Always the `JobPosting` logo                                                                                                                                                              |
| Company edited         | The logo stays (usually a typo fix); the user can remove it                                                                                                             | Clearing on edit: loses a good logo                                                                                                                                                       |
| Storage off or failing | No download, no logo, draft unchanged. One log field gives the reason.                                                                                                  | An error to the user                                                                                                                                                                      |
| CI and e2e             | No storage container: API tests use a fake, browser tests stub `/logos/*`                                                                                               | SeaweedFS in the shared e2e stack: about 300 MB pull per job                                                                                                                              |

**Name comparison.** Move `DraftGrounder.normalize` (strips marks, NFKD, lowercases, separators become spaces) into a shared class, then:

- Drop legal forms at the start or end (Oy, Oyj, Ab, Ltd, LLC, Inc, GmbH, AG, SA, BV, A/S and similar), always keeping one word.
- Match whole words in `alt`, `title` and the decoded URL **path**. The host is ignored, or every image on a company's own site would match.
- Also match the joined form (`acmecorp.png`). Names under 3 characters match only in `alt` and `title`.
- Non-Latin names work in `alt` and `title`. Transliterated file names do not match.

**Several matches, banners, photos.** An `<img>` match also needs the word "logo" in one of the four attributes, or a file name, `alt` or `title` equal to the company name. So "Acme team at work" is skipped. Order: "logo" plus name, then exact name, then page order. Try at most 3 different URLs; the first that passes the checks wins. Rejected: guessing from pixels.

**SSRF and robots.txt.** Reuse `GuardedHttpClient` and `RobotsPolicy` for every image and redirect. If robots refuses, there is no logo.

**Build or reuse**

- `@aws-sdk/client-s3` 3.1200.0 (Apache-2.0, published today): the official client. **New dependency, needs approval.** `aws4fetch` is far smaller but was last published in August 2024. `files-sdk` adds more than one PUT needs.
- Image header check: our own, about 120 lines for PNG, JPEG and WebP. `image-size` 2.4.0 (MIT) reads dimensions, but we also need animation and scan checks. Its vulnerability history is not verified.
- `sharp` is not added.

## Server load protection

Existing outer limits: 5 extracts/min/IP, one running per user, 30/day/user, 300/day in total.

| Threat                                       | Limit                                                                                        | Enforced in                                              | Test                                                                  |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------- |
| Huge file, missing or false `Content-Length` | 256 KiB, checked on the header and on bytes received                                         | `HttpExchange`, `BodyBuffer` (exist), new `maxBodyBytes` | Chunked body over the limit; small declared length with a larger body |
| Slow response                                | 5 s for the whole logo step: robots.txt, all tries, upload, claim. Abort destroys the socket | `DeadlineRunner` (exists)                                | Server that drips bytes                                               |
| gzip/br bomb                                 | We ask for `identity` and refuse any other encoding before the body                          | `HttpExchange` (exists)                                  | gzip image is refused                                                 |
| Pixel bomb                                   | Each side 32-2048 px, at most 2 MP, side ratio at most 8:1, read from the header             | `ImageInspector` (new)                                   | 50,000 x 50,000 header in a tiny file                                 |
| Compressed metadata (zTXt, iTXt, iCCP)       | Never inflated; chunks are skipped by length                                                 | `ImageInspector`                                         | PNG with a zTXt bomb: constant memory                                 |
| Animated images                              | APNG and animated WebP refused; GIF, TIFF, AVIF, ICO not accepted                            | `ImageInspector`                                         | One fixture each                                                      |
| JPEG with very many scans                    | At most 20 scan markers                                                                      | `ImageInspector`                                         | 21 scans refused                                                      |
| SVG/XML                                      | Refused by content type and by signature                                                     | loader and inspector                                     | SVG sent as `image/png`                                               |
| Broken or endless chunks                     | Each step must move forward and stay inside the buffer                                       | `ImageInspector`                                         | Zero-length and truncated segments                                    |
| Thousands of `<img>`                         | First 300 kept; URL at most 2048 characters, texts 300; at most 3 downloads                  | `HtmlContentCollector`, finder                           | Page with 20,000 matches                                              |
| Many users at once                           | Shares the 4 page-read slots. A full queue means no logo, not an error                       | `PageReadLimiter` (exists)                               | Slots busy: draft returned without a logo                             |
| Native memory, decoder threads               | Not applicable: nothing is decoded                                                           | design                                                   | No image library in `package.json`                                    |

**Can a timeout stop native decoding?** Do not rely on it: aborting a promise does not stop native work already running. A real stop needs a separate process that can be killed. This is the main reason not to decode.

**What the limits do not cover**

- The viewer's browser still decodes the image: at most about 8 MB each, plus any metadata bomb. Logos load lazily, and users see only logos they attached.
- Checking a header does not prove the file is intact. A broken image shows initials.
- Limits are per process. Many accounts can still use up the 300 daily attempts.
- Parsing the 2 MiB HTML page is synchronous today and stays so.
- The SDK's own memory use is unmeasured; step 4 measures it.
- Storage worst case: 300 x 256 KiB = 75 MB/day, so 5 GB fills in about 68 days of full abuse. At an assumed 20 KB per logo it takes over 2 years. When full, new logos stop and nothing else breaks.

## Data model and the leftover column

Column `applications.logo_key character(64) NULL` with check `CHK_applications_logo_key_sha256`. The new key is a SHA-256 hash, so it needs exactly this type. That is why the name is reused, not because the old schema exists.

New migration `AddApplicationLogo<timestamp>`: a different class name, and a timestamp above 1798585272160.

`up()`, in one transaction:

1. `ADD COLUMN IF NOT EXISTS "logo_key" character(64)`; raise an error if an existing column has another type.
2. Drop every `CHECK` that covers only `logo_key`, found through `pg_constraint`, because the old name is not in `main`.
3. Add the new check. A bad old value fails the migration loudly and changes nothing.
4. `DELETE FROM "migrations" WHERE "name" = 'AddApplicationLogoKey1798585272160'`. Otherwise a later revert would hit a migration with no source file.

| Case                    | After `up()`                                         | After `down()`                                |
| ----------------------- | ---------------------------------------------------- | --------------------------------------------- |
| Fresh database          | Column and check                                     | Both removed                                  |
| Leftover column and row | Same schema, **old values kept**, orphan row removed | Same as fresh; the orphan row is not restored |

`down()` refuses with a clear error while any `logo_key` is set, so data is never dropped silently. Old values show a logo only if an object with that key is at the bucket root; otherwise initials.

## API and frontend

- `POST /applications/extract`: adds `logoKey: string | null`.
- `POST /applications`: optional `logoKey` (64 hex, otherwise 400). A valid but unclaimed key saves with `null`.
- `PATCH /applications/:id`: `logoKey` accepts only `null` (remove).
- Application and board card responses: add `logoKey`. No new error types.
- Web schemas use `.nullable().default(null)`, so the new web works with the old API. The old web strips the field. `logoKey` is sent only when there is one, because the old API rejects unknown fields.

Env (all optional; the access key turns the feature on and then requires the rest): `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. Endpoint is `https`, or `http` on loopback.

## Steps

One PR per step into `feature/vacancy-logo`; all runs on `sonnet` unless noted. "Review" is the end-of-PR round.

**0. Save this plan** (`docs/plans/vacancy-logo.md`, new)

- `doc-updater`, `haiku`. Depends on: approval. Risk: Low
- Commit: `docs: add the vacancy logo plan`

### Phase 1: independent parts

**1. Find logo candidates** (`apps/api/src/vacancy-extraction/page/`, `logo/` new)

- Action: collect bounded `<img>` data in `HtmlContentCollector`; read the logo (string, `ImageObject` or array) in `JobPostingReader`; resolve URLs against the final page URL; add `CompanyNameMatcher` and `LogoCandidateFinder`. No network.
- Watch: `JobPostingReader` returns `null` when all fields are empty. The logo must not count there, or a posting with only a logo would trigger a paid model call. `PageInputBuilder` picks fields by name, so nothing new reaches the model; pin that with a test.
- `backend-developer`. Review: code, security. Risk: Medium
- Commit: `feat(api): find company logo candidates on a vacancy page`

**2. Download and check an image** (`logo/image-inspector.ts`, `logo/logo-image-loader.ts`, new)

- Action: everything in the protection table. Export `GuardedHttpClient` and `RobotsPolicy` from `VacancyPageModule`. Accept `image/png`, `image/jpeg`, `image/jpg`, `image/webp`; the signature decides the stored type.
- `backend-developer`. Review: code, security. Risk: High
- Commit: `feat(api): load logo images within strict limits`

**3. Migration and entity**

- Action: as above, with e2e tests for fresh, leftover, wrong type, revert, and revert refused with data. Clear `applications` in `migrations.e2e-spec.ts` before reverting. Update `docs/data-model.md`.
- `backend-developer`. `security-reviewer` right after the step, then code review. Risk: High
- Commit: `feat(api): add the logo key column to applications`

**4. Storage and claims** (`apps/api/src/logos/`, new)

- Action: abstract `LogoStorage`, `S3LogoStorage` (path-style, abort signal, at most 2 tries, checksums only when required), `LogoClaims` (Redis, 2 s wait, failure means "not claimed"). Env validation, `.env.example`, blank values in `vitest.config.e2e.ts`.
- `apps/e2e/support/e2e-env.ts` must list the new variables in the same PR, because its test compares them. That edit goes to `frontend-developer`.
- Check: measure API memory with and without the client in a 512 MB container.
- `backend-developer`. Review: code, security (new dependency). Risk: Medium
- Commit: `feat(api): store logos in S3-compatible storage`

**5. Local storage container** (`docker-compose.yml`, `docker-compose.override.yml`, `Makefile`, SeaweedFS config new, `docs/local-development.md`)

- Action: `chrislusf/seaweedfs:4.59` pinned by digest, S3 port on `127.0.0.1:8333` only, named volume, health check, public read on `company-logos` only. Start it in `make infra`. Throwaway values shared with step 4: region `us-east-1`, bucket `company-logos`, key `job-tracker-local`, secret `job-tracker-local-secret`.
- The containerised `api` keeps logos off: `localhost` there is the container itself, and plain http to another host is refused.
- `devops-engineer` verifies how the bucket is created and how anonymous read is set. Review: security. Risk: Medium
- Commit: `feat(docker): add local S3 storage for logos`

**6. Same-origin logo path** (`apps/web/vercel.json`, `vite.config.ts`, `test/hosting/*`)

- Action: route `^/logos/([0-9a-f]{64})$` to `$LOGO_BASE_URL/$1`, placed before the page headers, with `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and rewrite caching on. The matching Vite proxy defaults to local storage. `vite-hosting-headers.ts` already supports env destinations.
- `frontend-developer`. Review: code, security. Risk: Medium
- Commit: `feat(web): serve logos from the app origin`

### Phase 2: connect

**7. Logo on applications and board** (DTOs, mappers, services in `applications` and `board`; `applications.md`, `board.md`)

- Action: check the claim **before** the create transaction. In `UpdateApplicationDto`, omit the inherited `logoKey` and declare a null-only one.
- Depends on: 3, 4. `backend-developer`. Review: code, security. Risk: Medium
- Commit: `feat(api): save and return the application logo`

**8. Logo in extraction** (`VacancyLogoService` new; service, pipeline outcome, response DTO, log record, `vacancy-extraction.md`)

- Action: run find, load, store and claim after the pipeline succeeds, inside the user's slot. The service never throws. Log `logoResult` (`stored`, `none`, `refused`, `failed`, `off`), never the URL.
- Depends on: 1, 2, 4. `backend-developer`. Review: code, security. Risk: Medium
- Commit: `feat(api): return a logo with the vacancy draft`

### Phase 3: web and production

**9. Show the logo** (`CompanyAvatar` new in `entities/application/ui`; `ApplicationCard`, `ApplicationHeader`, `ApplicationMatch`; two schemas)

- Action: `<img alt="" loading="lazy" draggable={false}>` on a light background, contained, initials on error. Not draggable, so it does not disturb card dragging.
- Depends on: 6, and the step 7 contract. `frontend-developer`. Review: code, fsd. Risk: Low
- Commit: `feat(web): show company logos`

**10. Logo in the form** (`use-vacancy-autofill.ts`, form values, `ApplicationForm`)

- Action: preview with "Remove logo". Undo restores the previous logo; a new result replaces it. The edit form can remove a saved logo. Add one e2e test with a stubbed draft and `/logos/*` under the real CSP.
- Depends on: 7, 8, 9. `frontend-developer`. Review: code, fsd, security. Risk: Medium
- Commit: `feat(web): preview and remove the autofilled logo`

**11. Production settings** (`ci.yml`, `deploy-preflight.sh`, `render-env-vars.sh`, `docs/deployment.md`, README)

- Action: pass the two secrets, and endpoint, region and bucket as literals. Preflight: both keys or neither. Without keys the feature is off.
- Depends on: 4, manual step 2. `devops-engineer`, then `doc-updater`. Review: security. Risk: Medium
- Commit: `feat(ci): configure logo storage in production`

**Final PR** `feature/vacancy-logo` into `main`: short integration review and one full suite run.

### Parallel sessions (at most 3 at once)

| Group | Steps   | Starts after                                                         |
| ----- | ------- | -------------------------------------------------------------------- |
| A     | 1, 2, 3 | Step 0 is merged                                                     |
| B     | 4, 5, 6 | Step 0 is merged and a session slot is free                          |
| C     | 7, 8    | 7: steps 3 and 4 merged. 8: steps 1, 2 and 4 merged                  |
| D     | 9, 11   | 9: steps 6 and 7 merged. 11: step 4 merged and the endpoint is known |

Step 10 runs alone. API e2e and `make e2e` take turns.

The project rule in `docs/agent-workflows.md` applies: each session commits to its own part branch and does not push or merge. Part branches for steps 1-3: `feature/vacancy-logo-find`, `feature/vacancy-logo-load`, `feature/vacancy-logo-migration`.

## Manual steps for you

1. Confirm that the `company-logos` bucket (`public_read`) and both GitHub secrets still exist. Do not send me their values.
2. Give the storage endpoint URL and region of the second project. They are not secret.
3. Allow one read-only production query: how many `logo_key` values are set, and the name of the old check.
4. Before the final merge, set `LOGO_BASE_URL` = `<endpoint>/company-logos` in Vercel (Production).
5. After the deploy, try a few real links and check the logo, its response headers and repeat-load caching.

**Deploy order.** Vercel variable first, then merge. CI migrates, then deploys the API; the web may go live before or after. Either order is safe: a missing piece only means initials. A code rollback is safe because the column is nullable.

## Testing

- Unit: matcher (legal forms, Cyrillic, slugs, short names), finder, inspector, loader, storage adapter against a local HTTP server, claims with Redis down, logo service failures.
- API e2e: another user's claimed key saves as `null`; `PATCH` on another user's application gives 404; a logo failure keeps the draft and quota unchanged; both migration cases.
- Web: fallback to initials, undo, remove, a key sent only when present, an old API answer without the field.
- By hand: a real PUT and public read on SeaweedFS in step 8, and on Neon after the deploy.

## Risks

- **The Vercel rewrite may not proxy or cache the bucket as expected.** Check after the deploy. Fallback: a direct bucket link plus its host in the CSP.
- **SDK checksums may not suit Neon's S3 subset.** Use "only when required", and test by hand.
- **CI never uses real storage**, so an adapter fault can pass CI. The effect is limited to missing logos.
- **A wrong logo is still possible.** The preview and Remove button cover it.

## Left out of v1

SVG, GIF and AVIF; resizing; manual upload; adding a logo on edit or to old applications; deleting stored files; logos on the contacts page; `srcset`, CSS backgrounds, `og:image`, favicons, `<base href>`; transliteration.

## Done when

- [ ] Both sources work on synthetic pages, and every row of the protection table has a passing test
- [ ] With storage off or down, autofill, quota and saving behave as today
- [ ] The migration passes on fresh and leftover databases
- [ ] `pnpm lint`, `pnpm test`, `pnpm build`, API e2e and `make e2e` pass

## Verified and assumed

**In code:** guarded client limits, refusal of encoded responses, redirect and robots checks; 35 s and 45 s limits; `forbidNonWhitelisted` behaviour as documented in the DTOs; hosting plugin support for env destinations; refresh cookie path `/api/v1/auth`, so it is not sent to `/logos`; the e2e env comparison test; initials in the three components; package versions and licences. The autofill spec has no logo state.

**Assumptions:** TypeORM skips applied migrations by name and fails to revert one without a source file (step 3 tests this); Vercel rewrite caching; SeaweedFS bucket and access setup; SDK memory; 20 KB average logo; what the old production values and bucket objects contain.

## Approved by the user (2026-12-30)

- No decoding and no conversion on the server, no `sharp`: PNG, JPEG and WebP up to 256 KiB are stored as they are. SVG, animated images and larger files show initials.
- The strict `<img>` rule, and skipping a `JobPosting` logo that names another company.
- A preview with "Remove logo" in the form, without a mockup.
- The new dependency `@aws-sdk/client-s3`.
- Stored logos are never deleted in v1.
- No real storage in CI; manual checks on SeaweedFS and Neon.
