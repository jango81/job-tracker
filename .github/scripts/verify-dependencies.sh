#!/usr/bin/env bash
# Checks that the live API reaches PostgreSQL and Redis. Render reports a deploy as live
# from /health/live, which touches neither, so wrong credentials would go unnoticed.
# Prints only fixed texts and the HTTP status, never the response body.
set -euo pipefail

retry_interval="${RETRY_INTERVAL_SECONDS:-5}"
# Neon may be waking up and Redis may still be connecting.
verify_timeout="${VERIFY_TIMEOUT_SECONDS:-120}"
# Right after the deploy is live, the old healthy instance may still answer and hide a
# broken new version, so one good answer is not enough.
required_successes=3

if [[ "$API_URL" != https://* ]]; then
  echo '::error::API_URL must use https, because the request carries ORIGIN_SECRET'
  exit 1
fi

# Sets problem to an empty string when both dependencies are up.
check_health() {
  local response status body down
  # The secret goes through a pipe, so it never appears in process arguments.
  # Redirects are not followed, so the secret stays with this host.
  if ! response="$(curl --silent --connect-timeout 5 --max-time 10 \
    --header @<(printf 'X-Origin-Secret: %s\n' "$ORIGIN_SECRET") \
    --write-out '\n%{http_code}' "$API_URL/api/v1/health")"; then
    problem='the API is unreachable'
    return
  fi
  status="${response##*$'\n'}"
  body="${response%$'\n'*}"

  case "$status" in
    200)
      problem='HTTP 200 without a valid health report'
      if jq --exit-status '
        .status == "ok" and .details.database.status == "up" and .details.redis.status == "up"
      ' <<<"$body" >/dev/null 2>&1; then
        problem=''
      fi
      ;;
    503)
      problem='HTTP 503 without a valid health report'
      # Prints only the two names written here, never text from the body.
      down="$(jq --raw-output '
        .details as $details
        | ["database", "redis"]
        | map(select($details[.].status == "down"))
        | join(" and ")
      ' <<<"$body" 2>/dev/null)" || down=''
      if [[ -n "$down" ]]; then
        problem="the API cannot reach: $down"
      fi
      ;;
    403) problem='HTTP 403, the API rejected ORIGIN_SECRET' ;;
    *) problem="HTTP $status" ;;
  esac
}

last_problem=''
successes=0
deadline=$((SECONDS + verify_timeout))
while true; do
  check_health
  if [[ -z "$problem" ]]; then
    successes=$((successes + 1))
    if ((successes == required_successes)); then
      echo 'The live API reaches PostgreSQL and Redis.'
      exit 0
    fi
  else
    successes=0
    if [[ "$problem" != "$last_problem" ]]; then
      echo "Not ready: $problem"
    fi
  fi
  last_problem="$problem"
  # A started streak may finish after the deadline, so the loop ends only on a failure.
  ((SECONDS < deadline || successes > 0)) || break
  sleep "$retry_interval"
done

echo "::error::Dependency check failed: $problem. The new version is already live and was not rolled back."
exit 1
