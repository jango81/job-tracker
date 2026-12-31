# Deployment

Last updated: 2026-12-31

How the production setup works, how to operate it and how to recover it. `https://<project>.vercel.app` and `https://<service>.onrender.com` stand for the real addresses.

Entry points:

- `.github/workflows/ci.yml`: the pipeline; its deploy steps are the scripts in `.github/scripts/`
- `render.yaml`: the Render service (Blueprint)
- `apps/web/vercel.json`: proxy, headers and caching of the web app
- `apps/api/src/config/env.validation.ts`: every variable the API accepts

Dashboard settings of Render, Vercel, Neon, Upstash and GitHub are not in the repository. This page describes what they should be; check the dashboard for what they are.

## Overview

```text
 Browser
    |  https://<project>.vercel.app
    v
 Vercel: web app (static files) ---- /logos/* ----> Neon Object Storage: company logos
    |  proxies /api/* and sets X-Origin-Secret                      ^
    v                                                               | TLS, uploads
 Render, free plan, Frankfurt: API (Docker image) ------------------'
    |                      |
    | TLS                  | TLS
    v                      v
 Neon: PostgreSQL 17    Upstash: Redis (rate limits)
```

- The browser talks to one origin only. The Vercel proxy sends `/api/*` to Render and `/logos/<key>` to the public bucket of [company logos](#company-logos).
- The Render address is public, so the API answers `403` to any request without the right `X-Origin-Secret`. Only `GET` and `HEAD` on `/api/v1/health/live` are open. With the secret, the API trusts `X-Forwarded-For` for the client IP. Details: [Trusted proxy and origin secret](../apps/api/docs/authentication.md#trusted-proxy-and-origin-secret).
- Vercel answers `404` for `/api/v1/health`, because that report names the dependencies and touches both on every call.

## Deploy pipeline

A push to `main` runs CI and then deploys the API. Each job starts only when the previous one succeeded.

```text
 push to main
    |--> Vercel builds and deploys the web app (independent)
    |
    '--> CI checks --> preflight --> migrate --> deploy
                                                 1. replace the Render variables
                                                 2. deploy this commit, wait for live
                                                 3. dependency check
```

| Step             | Guarantees                                                                                                                                                                                   | Fails when                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI checks        | Format, lint, types, unit and e2e tests, build and Docker image build pass                                                                                                                   | Any of these jobs fails                                                                                                                                          |
| Preflight        | All 14 required secrets are present and well formed, `LLM_API_KEY` is well formed if set, the two `S3_*` secrets are both well formed or both empty, and the Render key can read the service | A required secret is missing, any secret is malformed or only one `S3_*` secret is set (all are listed by name, never by value), or Render does not answer `200` |
| Migrate          | The schema is up to date before the new code starts                                                                                                                                          | A migration or the database connection fails; the running API is not touched                                                                                     |
| Render variables | Render holds exactly the list that CI sends; an empty optional variable is left out                                                                                                          | A required value is empty, only one `S3_*` secret is set or one has whitespace or non-ASCII characters, or Render does not answer `200`                          |
| Deploy           | Render reports the deploy of this commit as `live`                                                                                                                                           | The build or start fails, the deploy is canceled, or it is not live within 30 minutes                                                                            |
| Dependency check | The live API reaches PostgreSQL and Redis: three good answers in a row from `GET /api/v1/health`                                                                                             | A dependency stays down, or `ORIGIN_SECRET` is rejected, for about two minutes. **The new version is live and stays so**                                         |

Good to know:

- Runs on `main` go one at a time, and a started run always finishes. Only the newest waiting run is kept, so a commit in between may never be deployed on its own.
- The image scan (Grype) runs next to the deploy and never blocks it, so a newly published CVE cannot stop an unrelated change. A failed scan still marks the run as failed.
- A green scan means no HIGH or CRITICAL vulnerability with an available fix, not that there are no known vulnerabilities.
- The scan always rebuilds the runtime stage, but Render may reuse its own cached `apk upgrade` layer (an assumption, not tested). For an urgent Alpine package fix, deploy manually with a cleared build cache or bump the Node base image.
- The secrets live in the GitHub environment `production`, which only `main` may use.
- Of the three deploy jobs, only migrate installs dependencies. They never share a runner with the Render, JWT, origin, Redis, LLM or S3 secrets.
- Three good answers are needed because the old instance may still answer right after the deploy is live.
- **Web and API can go live in either order.** Vercel does not wait for this pipeline, not even for the tests. It can also skip a commit that does not affect the web app. An API change must therefore work with both the old and the new web app.

### Migrations

The old API code keeps running until the new deploy is live, so every migration must be backward compatible:

1. **Expand:** add the new column or table and deploy code that works with both forms.
2. **Contract:** remove the old form in a later release, when no running code uses it.

The Actions log is public and a driver error can quote user data. A failed migration therefore prints only the migration name, the error code and the table, column and constraint names. To see the full error, run it locally:

```bash
pnpm --filter @job-tracker/api migration:run
```

This uses the `POSTGRES_*` values in `apps/api/.env`; variables set in the shell win. If the migration passes on the local database, the cause is probably in the production data. Create a Neon branch (a copy of the database) and run the command against that branch, with `POSTGRES_TLS=true` and the owner role. Do not test against the production branch.

## Where each variable lives

### GitHub secrets, environment `production`

Every secret is required except `LLM_API_KEY`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. None may contain whitespace. Preflight checks this and the rules below.

| Secret                        | Purpose                                                                       | Rule                                                                    | Sent to Render |
| ----------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------- |
| `POSTGRES_HOST`               | Neon host for the API                                                         | Bare host name: no scheme, port or path                                 | yes            |
| `POSTGRES_DB`                 | Database name, for the API and the migrations                                 | none                                                                    | yes            |
| `POSTGRES_USER`               | Role of the API                                                               | Must differ from `MIGRATION_POSTGRES_USER`                              | yes            |
| `POSTGRES_PASSWORD`           | Password of that role                                                         | 16+ characters                                                          | yes            |
| `MIGRATION_POSTGRES_HOST`     | Neon host for the migrations                                                  | Bare host name                                                          | no             |
| `MIGRATION_POSTGRES_USER`     | Owner role                                                                    | Must differ from `POSTGRES_USER`                                        | no             |
| `MIGRATION_POSTGRES_PASSWORD` | Password of the owner role                                                    | 16+ characters                                                          | no             |
| `REDIS_HOST`                  | Upstash host                                                                  | Bare host name                                                          | yes            |
| `REDIS_PASSWORD`              | Upstash password                                                              | 16+ characters                                                          | yes            |
| `JWT_ACCESS_SECRET`           | Signs the access tokens                                                       | 32+ characters                                                          | yes            |
| `ORIGIN_SECRET`               | Shared with Vercel, proves the request's origin                               | 32+ characters                                                          | yes            |
| `CORS_ORIGIN`                 | Address of the web app                                                        | One lowercase `https://` origin, without a port, path or trailing slash | yes            |
| `LLM_API_KEY` (optional)      | Key of the AI provider; empty turns [vacancy autofill](#vacancy-autofill) off | Printable ASCII only                                                    | yes, if set    |
| `S3_ACCESS_KEY_ID` (optional) | Key id of the [logo storage](#company-logos); set both `S3_*` or neither      | Printable ASCII only                                                    | yes, if set    |
| `S3_SECRET_ACCESS_KEY` (opt.) | Secret of that key                                                            | Printable ASCII only                                                    | yes, if set    |
| `RENDER_API_KEY`              | Lets CI set the variables and deploy                                          | none                                                                    | no             |
| `RENDER_SERVICE_ID`           | The Render service                                                            | Looks like `srv-...`                                                    | no             |

### Literals in `ci.yml`

| Variable                 | Value                                                                  | Used by                                    |
| ------------------------ | ---------------------------------------------------------------------- | ------------------------------------------ |
| `NODE_ENV`               | `production`                                                           | API                                        |
| `POSTGRES_PORT`          | `5432`                                                                 | API, migrations                            |
| `POSTGRES_TLS`           | `true`                                                                 | API, migrations                            |
| `REDIS_PORT`             | `6379`                                                                 | API                                        |
| `REDIS_TLS`              | `true`                                                                 | API                                        |
| `REDIS_DB`               | `0`                                                                    | API                                        |
| `JWT_ACCESS_TTL_SECONDS` | `900`                                                                  | API                                        |
| `REQUIRE_ORIGIN_SECRET`  | `true`                                                                 | API: no start without the secret           |
| `LLM_BASE_URL`           | `https://api.deepseek.com`                                             | API: [vacancy autofill](#vacancy-autofill) |
| `LLM_MODEL`              | `deepseek-flash`                                                       | API: vacancy autofill                      |
| `LLM_EXTRA_BODY`         | `{"thinking":{"type":"disabled"}}`                                     | API: vacancy autofill                      |
| `S3_ENDPOINT`            | `https://br-odd-bird-bhxq8ckb.storage.c-10.eu-central-1.aws.neon.tech` | API: [company logos](#company-logos)       |
| `S3_REGION`              | `eu-central-1`                                                         | API: company logos                         |
| `S3_BUCKET`              | `company-logos`                                                        | API: company logos                         |
| `API_URL`                | `https://<service>.onrender.com`                                       | Dependency check only, not on Render       |

Keep `JWT_ACCESS_TTL_SECONDS` at 900 or less. The API accepts more, but then a request held by a waking host could still run after the user saw it fail; see [Token lifetime limit](./authentication-flow.md#waiting-for-a-sleeping-api).

### Render

Set nothing by hand. Every deploy replaces the whole list with the values above, and **deletes any other variable**. Render sets `PORT` itself. The remaining API variables (`LOG_LEVEL`, `REFRESH_TOKEN_TTL_SECONDS`, `ERROR_TYPE_BASE_URL`) use the defaults from `env.validation.ts`. To set one, add it to both `ci.yml` and `.github/scripts/render-env-vars.sh`.

The five `S3_*` variables are sent together or not at all. Without the two secrets the three literals are left out too.

### Vercel, Production variables

| Variable                       | Value                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_ORIGIN`                   | `https://<service>.onrender.com`, without a trailing slash                                                                                                                                      |
| `ORIGIN_SECRET`                | Same value as in GitHub, stored as Sensitive                                                                                                                                                    |
| `LOGO_BASE_URL`                | `https://br-odd-bird-bhxq8ckb.storage.c-10.eu-central-1.aws.neon.tech/company-logos`: `https`, no trailing slash, not a secret. Without it logos should not load and initials show (not tested) |
| `VITE_API_COLD_START`          | `true`: the web app [waits for a sleeping API](./authentication-flow.md#waiting-for-a-sleeping-api)                                                                                             |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`: use the pnpm version pinned in the root `package.json`                                                                                                                                     |
| `HUSKY`                        | `0`: do not install the git hooks                                                                                                                                                               |

A changed variable needs a redeploy.

## Service settings that matter

**Render**

- Blueprint Auto Sync is **off**. A sync redeploys a changed service and would bypass the order "migrations first, then deploy". Deploys on push are off in `render.yaml` for the same reason.
- The API key has only two permissions: `Environment variables: Write` and `Deployments: Run`.

**Neon**

- Use the direct host, not the one with `-pooler` in its name.
- There are two roles: the owner `neondb_owner` runs the migrations, and `job_tracker_app` runs the API. The API role must not be a member of `neon_superuser`.
- The migrations create the tables as the owner, so the API role needs default privileges to use new ones.
- Company logos are in Neon Object Storage of [another project](#company-logos), not in the database.

Check, as the owner:

```sql
-- Must be false (f)
SELECT pg_has_role('job_tracker_app', 'neon_superuser', 'MEMBER');

-- Must have a row for creator neondb_owner, type r (tables), with job_tracker_app=arwd
SELECT pg_get_userbyid(defaclrole) AS creator, defaclobjtype, defaclacl
FROM pg_default_acl;

-- Must be true for every table the API uses
SELECT tablename,
       has_table_privilege('job_tracker_app', format('%I.%I', schemaname, tablename), 'SELECT') AS can_read,
       has_table_privilege('job_tracker_app', format('%I.%I', schemaname, tablename), 'INSERT') AS can_write
FROM pg_tables
WHERE schemaname = 'public';
```

Set, as the owner:

```sql
GRANT USAGE ON SCHEMA public TO job_tracker_app;
-- Tables that already exist
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO job_tracker_app;
-- Tables that neondb_owner creates later
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO job_tracker_app;
```

**Vercel**

- Git Fork Protection is on, so a pull request from a fork cannot build with the variables without approval.
- Only `main` is deployed (`git.deploymentEnabled` in `vercel.json`).

**GitHub**

- A ruleset protects `main`.
- Actions are pinned to a full commit SHA and limited to an allowlist. Add an action from a new publisher to the allowlist first, or the workflow does not run.
- Workflows of pull requests from forks need approval.

## Changing a secret

No merge is needed. GitHub never shows a stored secret again, so keep your own copy in a password manager.

1. Change the value at the provider, if it comes from there.
2. Update it in GitHub. The command asks for the value:

   ```bash
   gh secret set <NAME> --env production
   ```

3. Re-run only the job "Deploy the api to production" of the **latest** `main` run. An older run would deploy its older commit.

   ```bash
   gh run list --workflow ci.yml --branch main --event push --limit 1
   gh run view <run-id> --json jobs \
     --jq '.jobs[] | select(.name == "Deploy the api to production") | .databaseId'
   gh run rerun --job <job-id>
   ```

Notes:

- This skips preflight, so check the format rules above yourself.
- GitHub allows a re-run for 30 days after the first run. After that, push a change to `main`.
- `MIGRATION_*` secrets are used only by migrate and need no deploy.
- A new `JWT_ACCESS_SECRET` (`openssl rand -base64 48`) makes all access tokens invalid. The web app then refreshes them with the cookie, so users stay signed in.
- A password replaced at Neon or Upstash stops working for new connections at once, so the API has errors until the deploy is live.

### Rotating ORIGIN_SECRET

The API accepts one value only, so there is a short outage between the two deploys. Prepare everything first to keep it to one Vercel build:

1. Generate a value: `openssl rand -hex 32`.
2. Save it in Vercel as `ORIGIN_SECRET`. Do **not** redeploy yet; the live web app keeps the old value.
3. Save it in GitHub and re-run the deploy job as above.
4. When the job log shows the deploy as `live`, redeploy the web app in Vercel at once. The outage starts at `live` and ends when Vercel is ready.
5. Run smoke checks 1 and 2.

Do not merge to `main` during these steps: Vercel would build with the new value too early.

Meanwhile every API request through Vercel gets `403`. Users see "We could not load your account" on page load, or "We could not complete the request" on sign-in, and changes fail. Nobody is signed out, because only a `401` ends a session.

## Vacancy autofill

Autofill sends the text of a vacancy page to an AI model, currently at DeepSeek ([how it works](../apps/api/docs/vacancy-extraction.md)). In production it is on only when the secret `LLM_API_KEY` is set. The deploy log says `Vacancy autofill: on.` or `off`.

"Re-run the deploy job" below means step 3 of [Changing a secret](#changing-a-secret). It skips preflight, so check the key yourself: printable ASCII only, no spaces or line breaks. With a malformed key the API does not start and the deploy fails.

### Turning it on

1. Set a spending limit at the provider first, or keep a small prepaid balance, whichever it offers.
2. Set the key. The command asks for the value:

   ```bash
   gh secret set LLM_API_KEY --env production
   ```

3. Re-run the deploy job.
4. Try a few real links by hand and compare each draft with its page.
5. Check that a cancelled request reaches the API.

### Turning it off

```bash
gh secret delete LLM_API_KEY --env production
```

Then re-run the deploy job. It removes the variable from Render. Availability answers `disabled`, extraction answers `503`, and the rest of the app works as before.

### Changing the model or the provider

The base URL, the model and the extra parameters are [literals in `ci.yml`](#literals-in-ciyml), so they change through a pull request, and the merge deploys them. Run the [eval](../apps/api/docs/vacancy-extraction.md#manual-eval) on the new model first.

A new provider also needs a new key. Keep this order, so that no key is sent to the wrong provider:

1. [Turn autofill off](#turning-it-off).
2. Merge the new literals and wait for the deploy.
3. [Turn autofill on](#turning-it-on) with the new key.

### Replacing the key

- **Planned:** create a new key at the provider, set it in GitHub, re-run the deploy job and try a link. Then revoke the old key.
- **Leaked:** revoke the key at the provider first, then set a new one and re-run the deploy job. Until that deploy is live, autofill fails with `503`; the rest of the app works.

### Spending limit

The API allows 300 attempts per UTC day for all users together. This caps requests, not money: one attempt can call the model twice, and the price depends on the model. The limit at the provider is the backstop.

## Company logos

During autofill the API stores the company logo in S3-compatible storage, and the browser loads it from `/logos/<key>`, which Vercel proxies to the bucket (`apps/web/vercel.json`).

- **Storage:** bucket `company-logos` in the separate Neon project `job-tracker-logos`. Anyone can read an object; writing needs the key.
- Logos are found only during autofill, so without `LLM_API_KEY` no new ones appear.
- The deploy log says `Company logos: on.` or `off`. No step of the pipeline checks that the key works.
- The endpoint and the bucket are written twice: in `ci.yml` and in `LOGO_BASE_URL` in Vercel. Change them together.
- The region `eu-central-1` was read from the host name and has not been confirmed separately.

"Re-run the deploy job" below means step 3 of [Changing a secret](#changing-a-secret). It skips preflight. The job still checks the two `S3_*` secrets: it fails before changing Render when only one is set, or when either contains whitespace or non-ASCII characters.

We have not verified the steps in the Neon console for creating and revoking a storage key; see Neon's documentation.

### Turning logos on

1. Check that the bucket exists and allows anonymous reads, and run [check 14](#company-logo-checks): writes and listing must be closed.
2. Set `LOGO_BASE_URL` in Vercel and redeploy the web app.
3. Create a storage key in Neon and set both secrets. Each command asks for the value:

   ```bash
   gh secret set S3_ACCESS_KEY_ID --env production
   gh secret set S3_SECRET_ACCESS_KEY --env production
   ```

4. Re-run the deploy job.
5. Autofill a few real links, then run [smoke checks 9 to 14](#company-logo-checks).

### Turning logos off

Delete **both** secrets, then re-run the deploy job:

```bash
gh secret delete S3_ACCESS_KEY_ID --env production
gh secret delete S3_SECRET_ACCESS_KEY --env production
```

No new logos are stored. Saved ones still show, because Vercel reads the bucket directly. If logos stay off, also revoke the key in Neon once the deploy is live.

### Replacing the storage key

Do not merge or run a deploy between setting the first and the second secret: the pair would not match, and nothing in CI can detect that.

- **Planned:** create a new key in Neon, set both secrets, re-run the deploy job and check that a new draft gets a logo. Then revoke the old key.
- **Leaked:** revoke the key first, then set a new one and re-run the deploy job. Until that deploy is live, autofill still works, only without logos.

Revoking restores nothing: whoever held the key may have overwritten or deleted objects. After the new key is live, check every stored logo, because an object's name is the SHA-256 of its bytes. List the keys in the production database:

```sql
SELECT DISTINCT logo_key FROM applications WHERE logo_key IS NOT NULL;
```

Save them to `keys.txt`, one per line, and run:

```bash
LOGO_BASE_URL=<value from Vercel>
for KEY in $(cat keys.txt); do
  [ "$(curl -s "$LOGO_BASE_URL/$KEY" | sha256sum | cut -c1-64)" = "$KEY" ] || echo "BAD $KEY"
done
```

Delete the objects that do not match; initials show until autofill stores the same image again. A missing object is also listed. Then purge the Vercel CDN cache, because a replaced image can stay cached.

### Removing one logo

For an unwanted or illegal image. It comes from a page a user chose, the app never deletes it, and our origin serves it as `immutable` for a year. `KEY` is the 64 hex characters of its image address.

1. In the production database: `UPDATE applications SET logo_key = NULL WHERE logo_key = '<KEY>';`
2. In the Neon project `job-tracker-logos`, delete the object `<KEY>` from the bucket `company-logos` (console steps not verified).
3. Purge the Vercel CDN cache.
4. Check that neither `<LOGO_BASE_URL>/<KEY>` nor `<web address>/logos/<KEY>` returns the image (403 or 404 expected).

A browser that already loaded the image may keep it, and a new autofill of the same page can store it again.

## Rollback

A rollback lasts until the next push to `main`, so also revert the bad commit there.

**API**, one of:

- Render dashboard: a manual deploy of an earlier commit. The variables stay as they are.
- GitHub: re-run an old `main` run (up to 30 days old). It deploys the old commit and also sends the non-secret variables from that commit's `ci.yml`, with today's secrets. Two effects on [vacancy autofill](#vacancy-autofill):
  - A run from before the LLM settings were added does not have them in its list, so it deletes them from Render. Autofill is then off, or missing if the old code does not have it.
  - A run from before a change of provider would send today's key to the old provider. Turn autofill off first.
- A re-run of an old run whose `ci.yml` lacks the `S3_*` settings deletes them from Render, so [company logos](#company-logos) go off.

**Web**: roll back to an earlier deployment in Vercel. Vercel then stops moving the production domain to new builds until you undo the rollback or promote a deployment. An old deployment also keeps its old variables: one from before an `ORIGIN_SECRET` change gets `403` on every API call.

**Migrations are never reverted.** Rolling back the code is unsafe when the old code does not fit the current schema or data:

- A later migration removed or renamed something the old code uses (a contract step).
- A later migration added a rule the old code breaks, such as a required column without a default.
- The new code already stored values the old code cannot read, such as a new stage.

In these cases fix forward with a new commit. After an expand-only migration, a code rollback is safe.

Production has a nullable `logo_key` column, with one filled row, left over from an earlier version. The migration `AddApplicationLogo1798665090883` keeps the value. Reverting that migration is refused while any `logo_key` is set, until it is cleared. The old value shows a logo only if the object exists in the bucket; otherwise initials show.

## Troubleshooting

### Render says `live`, but almost every route answers 503

Redis is unreachable. Every route except the health routes is rate limited, and the limit [fails closed](../apps/api/docs/authentication.md#rate-limiting) without Redis. Render sees no problem, because its check uses `/api/v1/health/live`, which touches no dependency.

Look for `redis connection error` in the Render logs. It is logged once per outage; `redis connection restored` marks the end.

| `errorCode`  | Likely cause                                                                      |
| ------------ | --------------------------------------------------------------------------------- |
| `ENOTFOUND`  | Wrong `REDIS_HOST`, or the Upstash database was removed                           |
| `ECONNRESET` | The server closed the connection: check the host, and that TLS is on              |
| `UNKNOWN`    | The error has no code. A wrong password can appear like this; so can other errors |

Check the host and password without showing them (needs Bash and `openssl`):

```bash
read -rp 'host: ' h; read -rsp 'password: ' p; echo
{ printf 'AUTH %s\r\nPING\r\n' "$p"; sleep 4; } \
  | timeout 15 openssl s_client -quiet -verify_return_error -connect "$h:6379" -servername "$h" 2>&1 \
  | grep -oE '^(\+OK|\+PONG|-[A-Z]+)|errno=[0-9]+|verify error|reset'
unset h p
```

- `+OK` and `+PONG`: both are right. If the API still fails, the values in GitHub differ; [change them](#changing-a-secret).
- `-WRONGPASS` or another `-...`: Redis refused the password.
- `errno=...`, `reset`, `verify error` or no output: no working TLS connection; check the host.

### Other problems

| Symptom                                                 | Cause and next step                                                                                                                                                         |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `403` on every API call through Vercel                  | `ORIGIN_SECRET` is missing in Vercel or differs from GitHub, or one side was not redeployed. See [Rotating ORIGIN_SECRET](#rotating-origin_secret)                          |
| Preflight fails                                         | The log names each bad secret and its rule. Fix it and re-run the failed jobs                                                                                               |
| `HTTP 403` from the Render API                          | The key lacks a permission; see [the two it needs](#service-settings-that-matter). Preflight only reads, so the error can also appear first in the deploy job               |
| The deploy ends with a failed status                    | Read the Render logs. The API does not start with an invalid variable (`Invalid environment variables`, with names only) or when PostgreSQL is unreachable after 3 attempts |
| Dependency check: "the API cannot reach: database"      | Neon is down or refuses the connection. Check Neon first, then `POSTGRES_*`                                                                                                 |
| Dependency check: "the API cannot reach: redis"         | See the section above                                                                                                                                                       |
| Requests fail only for a new table                      | The API role has no rights on it; check the default privileges                                                                                                              |
| "Check your connection and try again" after a long wait | The API did not wake up within 90 s; see [Limits](#limits)                                                                                                                  |
| `S3_... is not set` in preflight or in the deploy job   | Only one of the two `S3_*` secrets is set. [Set both](#turning-logos-on) or [delete both](#turning-logos-off)                                                               |
| Logos show as initials                                  | Check `LOGO_BASE_URL` in Vercel and [check 9](#company-logo-checks). If only new applications lack them: logos or autofill are off, or the storage key is wrong or revoked  |

## Smoke checks

Run them in Bash after a change to the proxy, the secrets or the hosting. Check 5 uses up your own sign-in limit for a minute.

```bash
WEB=https://<project>.vercel.app
API=https://<service>.onrender.com
code() { curl -s -o /dev/null -w '%{http_code}\n' "$@"; }

# 1. Direct access is closed: 403, 403, 200
code $API/api/v1/auth/me
code -H 'X-Origin-Secret: wrong' $API/api/v1/auth/me
code $API/api/v1/health/live
# 2. The proxy sets the secret and replaces a foreign one: 401, 401
code $WEB/api/v1/auth/me
code -H 'X-Origin-Secret: wrong' $WEB/api/v1/auth/me
# 3. Health: 404, 404, 404, 200
for p in health health/ HEALTH health/live; do code "$WEB/api/v1/$p"; done
# 4. Path tricks: never 200, never the words database or redis (seen: 308 and 404)
for p in /api//v1/health /api/v1//health /api/v1/health// /api/v1/%68ealth /api/v1/./health /api/v1/x/../health /api/v1/health%2F; do
  echo "== $p"; curl -s --path-as-is -w '\n%{http_code}\n' "$WEB$p" | tail -c 300; done
# 5. X-Forwarded-For cannot be forged: 401 five times, then 429 (run a minute after other sign-ins)
for i in 1 2 3 4 5 6 7; do code -X POST $WEB/api/v1/auth/login -H 'Content-Type: application/json' \
  -H "X-Forwarded-For: 203.0.113.$i" -d '{"email":"nobody@example.test","password":"not-a-real-password"}'; done
# 6. Variables are not expanded from the URL: literal, literal (do not print the body)
for v in ORIGIN_SECRET API_ORIGIN; do
  curl -s "$WEB/api/v1/\$$v" | grep -qF "\$$v" && echo literal || echo "CHECK $v"; done
# 7. API responses are not cached: no-store, never x-vercel-cache: HIT
for i in 1 2; do curl -s -D - -o /dev/null $WEB/api/v1/auth/me | grep -iE '^(HTTP|cache-control|x-vercel-cache|age)'; done
# 8. Headers: CSP on the page; a missing asset is 404 with CSP and without immutable; a real one is 200 and immutable
curl -sI $WEB/contacts | grep -iE '^HTTP|content-security|nosniff|cache-control'
curl -sI $WEB/assets/missing.js | grep -iE '^HTTP|content-security|cache-control'
curl -sI "$WEB$(curl -s $WEB/ | grep -oE '/assets/[^"]+\.js' | head -1)" | grep -iE '^HTTP|cache-control'
```

In the browser:

- A reload keeps the session.
- Moving a card adds exactly one status history entry.
- The console shows no CSP errors.
- `/contacts` opens directly from the address bar.
- An unknown `/api/v1/x` returns a problem document (JSON), not the web page.
- `sessions.ip` in the database holds the visitor's address, not the proxy's.
- After one client hits the sign-in limit, a client on another network can still sign in.
- After a cold start (15 minutes without requests) the session is still there.

### Company logo checks

Run them after the first deploy with logos and after a change to `/logos` or the storage. `KEY` is the 64 hex characters of a stored logo, from its image address in the app. The results below are expected; they are not yet verified in production.

```bash
WEB=https://<project>.vercel.app
KEY=<64 hex of a stored logo>
FAKE=$(openssl rand -hex 32)  # a valid key without a logo
head_of() { curl -s -D - -o /dev/null "$@" | grep -iE '^(HTTP|content-type|x-content-type|content-security|cross-origin-resource-policy|set-cookie|cache-control|x-vercel-cache|age|server|x-amz-|x-vercel-error)'; }

# 9. A stored logo: 200, image/*, nosniff, CSP "default-src 'none'; sandbox", Cross-Origin-Resource-Policy same-origin, no Set-Cookie
head_of $WEB/logos/$KEY
# 10. The same again: x-vercel-cache: HIT
head_of $WEB/logos/$KEY
# 11. An unknown key: 403 or 404, not cached for long
head_of $WEB/logos/$FAKE; head_of $WEB/logos/$FAKE
# 12. Never answered by the storage. Keep FAKE for PUT and DELETE, so no real logo can be lost
head_of $WEB/logos/$(echo $KEY | tr a-f A-F)
head_of $WEB/logos/x/$KEY
for m in PUT DELETE; do echo "== $m"; head_of -X $m $WEB/logos/$FAKE; done
# 13. Query strings: note HIT or MISS; the type must not become text/html
for q in x=1 x=2 response-content-type=text/html; do echo "== $q"; head_of "$WEB/logos/$KEY?$q"; done
# 14. The bucket itself, not through Vercel: write, delete, list. Never 2xx, 403 expected
LOGOS=<LOGO_BASE_URL>
code() { curl -s -o /dev/null -w '%{http_code}\n' "$@"; }
code -X PUT --data-binary x "$LOGOS/$FAKE"
code -X DELETE "$LOGOS/$FAKE"
code "$LOGOS?list-type=2"
```

- Check 10 never shows a `HIT`: try `CDN-Cache-Control` or `s-maxage` on the object.
- Check 12: other `/logos/...` paths return the web page (`index.html`) or a Vercel error, never an image or the storage's own answer (`x-amz-` headers).
- Check 13: if each new query is a `MISS`, the query string is probably part of the cache key. Unique queries then pass the CDN and use storage traffic. What to do about it is an open question.
- Check 14: if the `PUT` succeeds, the bucket is open. Close it and delete that object.

## Limits

- **Sleep:** the free Render service sleeps after 15 minutes without requests and needs about a minute to wake up. No measured time is available.
- **Long wake-up:** the web app waits up to 90 s, then shows "Check your connection and try again", although the user's network is fine. Trying again starts a new wait.
- **Upstash** removes an unused database after roughly 30 days and sends warning emails first. Without Redis almost the whole API answers `503`.
- **Not verified:** whether Render runs the image's `HEALTHCHECK` (`apps/api/Dockerfile`). It calls `/api/v1/health` every 30 seconds, so it would touch Neon and Upstash each time while the API is awake.

To remove the cold start handling, for example on a paid plan, follow "How to remove it" in [Waiting for a sleeping API](./authentication-flow.md#waiting-for-a-sleeping-api), and delete `VITE_API_COLD_START` in Vercel.

## Deleting or recreating the Render service

**Move the traffic away before you delete anything.** A deleted service frees its `onrender.com` name. Someone else could claim it and receive the proxied requests, with the origin secret and the users' tokens.

To replace the service:

1. Create the new service from `render.yaml`, turn Auto Sync off, and note its address and `srv-...` id.
2. In GitHub, set `RENDER_SERVICE_ID` and a new `ORIGIN_SECRET`. Set `API_URL` in `ci.yml` to the new address and merge it. A stale `API_URL` would send the new secret to the old address.
3. When the pipeline is green, set `API_ORIGIN` and `ORIGIN_SECRET` in Vercel to the new values and redeploy. The old service serves users until then.
4. Run the smoke checks, then delete the old service.

To delete the service without a replacement, first change `API_ORIGIN` and `ORIGIN_SECRET` in Vercel and redeploy, then delete it.

Never roll the web app back to a deployment from before the change: it still points to the old address.

## Related docs

- [apps/api/docs/authentication.md](../apps/api/docs/authentication.md): origin secret, rate limits, cookies
- [Authentication flow](./authentication-flow.md): the web client and a sleeping API
- [Data model](./data-model.md): tables and migrations
- [Git workflow](./git-workflow.md): how a change gets to `main`
