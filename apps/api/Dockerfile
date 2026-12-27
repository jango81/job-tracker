# syntax=docker/dockerfile:1

# Job Tracker API image.
#
# The build context is the REPOSITORY ROOT because the pnpm lockfile and workspace
# file live there. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t job-tracker-api .
#
# Stages: node-base (the pinned Node image) -> base (adds pnpm)
#         -> build (all deps, nest build) and prod-deps (production deps only);
#         node-base -> runtime (prod deps + dist, non-root).
# No secrets are baked in: configuration is passed as environment variables at run time.

# ---------------------------------------------------------------------------
# node-base: the only external image, pinned by tag and digest (multi-arch index).
# Dependabot updates both, so keep the reference literal in FROM, not in an ARG. It never
# changes the "-alpine3.24" suffix or the Node major (.github/dependabot.yml): bump by hand.
# ---------------------------------------------------------------------------
FROM node:24.24.0-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0 AS node-base

# ---------------------------------------------------------------------------
# base: Node plus the pnpm version pinned in the root package.json ("packageManager")
# ---------------------------------------------------------------------------
FROM node-base AS base
WORKDIR /repo
# Read from package.json, so the image, CI and local runs always use the same pnpm.
# The build fails when the field is missing. A "+sha..." suffix is dropped for npm.
# Installed from npm instead of corepack: corepack is not bundled with newer Node
# releases, and a pinned global install behaves the same everywhere.
COPY package.json ./
RUN pnpm_spec="$(node -p 'require("./package.json").packageManager.split("+")[0]')" \
    && npm install --global --no-fund --no-audit "${pnpm_spec}"
# Must match the cache mounts below. pnpm ignores the npm_config_* prefix.
ENV pnpm_config_store_dir=/pnpm/store
# Install manifests first so the dependency layer is cached until they change.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json

# ---------------------------------------------------------------------------
# build: install all dependencies (including dev) and compile to apps/api/dist
# ---------------------------------------------------------------------------
FROM base AS build
# --ignore-scripts skips the root "prepare" script (husky), which is useless here.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --filter @job-tracker/api...
COPY apps/api/nest-cli.json apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/
COPY apps/api/src apps/api/src
RUN pnpm --filter @job-tracker/api build

# ---------------------------------------------------------------------------
# prod-deps: a self-contained copy of the API with production dependencies only
# ---------------------------------------------------------------------------
FROM base AS prod-deps
# In a pnpm workspace apps/api/node_modules only holds symlinks into the root store,
# so "pnpm deploy" is used to produce a standalone node_modules in /prod.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @job-tracker/api --prod --ignore-scripts deploy /prod

# ---------------------------------------------------------------------------
# runtime: slim image, non-root user
# ---------------------------------------------------------------------------
FROM node-base AS runtime
# Alpine publishes security fixes faster than the Node image is rebuilt. Trade-off: the
# result is not reproducible, and the cached layer is refreshed only when an earlier layer
# changes, usually with a new Node image.
RUN apk upgrade --no-cache
ENV NODE_ENV=production
WORKDIR /app

# The app only needs the node binary. Drop package managers (npm, npx, yarn, corepack)
# to shrink the attack surface; they stay in the build stages.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*

# The official node image already ships an unprivileged `node` user (uid/gid 1000).
# package.json is required at run time because it carries "type": "module".
COPY --chown=node:node --from=prod-deps /prod/node_modules ./node_modules
COPY --chown=node:node --from=build /repo/apps/api/package.json ./package.json
COPY --chown=node:node --from=build /repo/apps/api/dist ./dist

USER node

# Default port; the real value comes from the PORT environment variable.
EXPOSE 3000

# Readiness: fails unless the health endpoint answers 2xx within 4 seconds; it returns 503
# when the database or Redis is down. PORT and ORIGIN_SECRET are read when the check runs.
# The secret is sent only when set, and never appears in the arguments or the output.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "\
const secret = process.env.ORIGIN_SECRET?.trim(); \
fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/v1/health', { \
  headers: secret ? { 'X-Origin-Secret': secret } : {}, \
  redirect: 'manual', \
  signal: AbortSignal.timeout(4000), \
}).then( \
  (res) => { console.log('HTTP ' + res.status); process.exit(res.ok ? 0 : 1); }, \
  (error) => { console.log(error.name); process.exit(1); }, \
);"]

# Same command as `pnpm start:prod`, without the package manager as PID 1 wrapper.
CMD ["node", "dist/main"]
