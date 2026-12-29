#!/usr/bin/env bash
# Replaces ALL environment variables of the Render service: a variable missing from
# these lists is deleted there. Takes effect with the next deploy.
set -euo pipefail

api_url="${RENDER_API_URL:-https://api.render.com/v1}"

# PORT is not here on purpose: Render sets it. An empty required variable is an error; an
# empty optional one is left out, so Render deletes it.
body="$(jq --null-input '
  def is_empty: (env[.] // "") == "";
  def entry: {key: ., value: env[.]};
  ([
    "NODE_ENV",
    "POSTGRES_HOST", "POSTGRES_PORT", "POSTGRES_DB", "POSTGRES_USER",
    "POSTGRES_PASSWORD", "POSTGRES_TLS",
    "REDIS_HOST", "REDIS_PORT", "REDIS_PASSWORD", "REDIS_TLS", "REDIS_DB",
    "JWT_ACCESS_SECRET", "JWT_ACCESS_TTL_SECONDS",
    "ORIGIN_SECRET", "REQUIRE_ORIGIN_SECRET",
    "CORS_ORIGIN"
  ] | map(if is_empty then error("\(.) is not set") else entry end))
  +
  (["LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL", "LLM_EXTRA_BODY"]
    | map(select(is_empty | not) | entry))')"

# The key and the body go through pipes, so they never appear in process arguments.
# The response echoes the values back, so tail keeps only the status line. (With
# --output /dev/null, curl cannot retry after a response that has a body.)
# The PUT is safe to retry.
status="$(printf '%s' "$body" | curl --silent --show-error \
  --request PUT \
  --header @<(printf 'Authorization: Bearer %s\n' "$RENDER_API_KEY") \
  --header 'Content-Type: application/json' \
  --data-binary @- \
  --write-out '\n%{http_code}' \
  --connect-timeout 10 --max-time 30 \
  --retry 3 --retry-all-errors --retry-max-time 120 \
  "$api_url/services/$RENDER_SERVICE_ID/env-vars" | tail -n 1)" || {
  echo '::error::Could not reach the Render API to update the environment variables'
  exit 1
}

if [[ "$status" != 200 ]]; then
  echo "::error::Updating the Render environment variables failed with HTTP $status"
  exit 1
fi
echo 'Render environment variables replaced.'
if [[ -n "${LLM_API_KEY:-}" ]]; then
  echo 'Vacancy autofill: on.'
else
  echo 'Vacancy autofill: off (LLM_API_KEY is empty).'
fi
