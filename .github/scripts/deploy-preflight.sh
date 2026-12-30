#!/usr/bin/env bash
# Checks the production secrets before the deploy changes anything. Reports every
# bad secret by name and never prints a value. The rules follow
# apps/api/src/config/env.validation.ts, and some are stricter on purpose (no whitespace
# anywhere, bare host names, one origin without a port). LLM_API_KEY is optional: empty
# turns vacancy autofill off. The two S3 keys are optional together: both empty turns
# company logos off, only one is an error. Then checks, read-only, that the Render key can
# access the service.
set -euo pipefail

api_url="${RENDER_API_URL:-https://api.render.com/v1}"

errors=0

# check NAME REGEX RULE
check() {
  local value="${!1:-}"
  if [[ -z "$value" ]]; then
    echo "::error::$1 is empty or not set"
  elif [[ "$value" =~ [[:space:]] ]]; then
    echo "::error::$1 must not contain whitespace"
  elif [[ ! "$value" =~ $2 ]]; then
    echo "::error::$1 $3"
  else
    return 0
  fi
  errors=$((errors + 1))
}

for name in POSTGRES_HOST MIGRATION_POSTGRES_HOST REDIS_HOST; do
  check "$name" '^[A-Za-z0-9.-]+$' 'must be a bare host name, without a scheme, port or path'
done
for name in POSTGRES_DB POSTGRES_USER MIGRATION_POSTGRES_USER RENDER_API_KEY; do
  check "$name" '.' 'must not be empty'
done
for name in POSTGRES_PASSWORD MIGRATION_POSTGRES_PASSWORD REDIS_PASSWORD; do
  check "$name" '^.{16,}$' 'must have at least 16 characters'
done
for name in JWT_ACCESS_SECRET ORIGIN_SECRET; do
  check "$name" '^.{32,}$' 'must have at least 32 characters'
done
check CORS_ORIGIN '^https://[a-z0-9.-]+$' \
  'must be one lowercase https origin, without a port, path or trailing slash'
check RENDER_SERVICE_ID '^srv-[A-Za-z0-9]+$' 'must look like srv-...'

if [[ -z "${LLM_API_KEY:-}" ]]; then
  echo 'LLM_API_KEY is empty: vacancy autofill will be off.'
else
  # The C locale makes the range plain ASCII.
  LC_ALL=C check LLM_API_KEY '^[!-~]+$' 'must contain only printable ASCII characters'
fi

if [[ -z "${S3_ACCESS_KEY_ID:-}" && -z "${S3_SECRET_ACCESS_KEY:-}" ]]; then
  echo 'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are empty: company logos will be off.'
else
  # The API accepts a secret without a key and silently keeps logos off, so catch it here.
  for name in S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY; do
    if [[ -z "${!name:-}" ]]; then
      echo "::error::$name is not set: set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither"
      errors=$((errors + 1))
    else
      LC_ALL=C check "$name" '^[!-~]+$' 'must contain only printable ASCII characters'
    fi
  done
fi

if [[ -n "${POSTGRES_USER:-}" && "$POSTGRES_USER" == "${MIGRATION_POSTGRES_USER:-}" ]]; then
  echo '::error::POSTGRES_USER must differ from MIGRATION_POSTGRES_USER: the API must not run as the database owner'
  errors=$((errors + 1))
fi

if ((errors > 0)); then
  echo "Preflight failed: $errors problem(s) to fix in the production environment."
  exit 1
fi
echo 'All required production secrets are present and well formed.'

# The key goes through a pipe, so it never appears in process arguments.
# tail drops the response body and keeps only the status line.
status="$(curl --silent --show-error \
  --header @<(printf 'Authorization: Bearer %s\n' "$RENDER_API_KEY") \
  --write-out '\n%{http_code}' \
  --connect-timeout 10 --max-time 30 \
  --retry 3 --retry-all-errors --retry-max-time 120 \
  "$api_url/services/$RENDER_SERVICE_ID/deploys?limit=1" | tail -n 1)" || {
  echo '::error::Could not reach the Render API'
  exit 1
}
if [[ "$status" != 200 ]]; then
  echo "::error::Render API check failed with HTTP $status; check RENDER_API_KEY and RENDER_SERVICE_ID"
  exit 1
fi
echo 'The Render key can access the service.'
