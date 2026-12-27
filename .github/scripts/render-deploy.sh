#!/usr/bin/env bash
# Deploys the commit GITHUB_SHA to Render and waits until it is live.
# Prints only the deploy id and its status changes.
set -euo pipefail

api_url="${RENDER_API_URL:-https://api.render.com/v1}"
poll_interval="${POLL_INTERVAL_SECONDS:-15}"
# A free instance can queue and build a Docker image for many minutes.
deploy_timeout="${DEPLOY_TIMEOUT_SECONDS:-1800}"
max_failed_requests=10

deploys_url="$api_url/services/$RENDER_SERVICE_ID/deploys"

fail() {
  echo "::error::$1"
  exit 1
}

# The key goes through a pipe, so it never appears in process arguments.
render_curl() {
  curl --silent --show-error --connect-timeout 10 --max-time 30 \
    --header @<(printf 'Authorization: Bearer %s\n' "$RENDER_API_KEY") "$@"
}

# Prints the ids of the listed deploys of this commit, newest first.
list_commit_deploys() {
  render_curl --fail "$@" "$deploys_url?limit=100" | jq --raw-output '
    map(.deploy | select(.commit.id == env.GITHUB_SHA))
    | sort_by(.createdAt) | reverse | .[].id'
}

# Earlier deploys of the same commit (a re-run), so they are not mistaken for the new one.
known_ids="$(list_commit_deploys --retry 3 --retry-all-errors)" ||
  fail 'Could not list the Render deploys; no deploy was started'

# Not retried: the request may have started a deploy even when the response is lost.
response="$(jq --null-input '{commitId: env.GITHUB_SHA}' |
  render_curl --request POST --header 'Content-Type: application/json' \
    --data-binary @- --write-out '\n%{http_code}' "$deploys_url")" ||
  fail 'No response to the deploy request; it may have started, check the Render dashboard'
http_status="${response##*$'\n'}"
[[ "$http_status" == 201 || "$http_status" == 202 ]] ||
  fail "Starting the deploy failed with HTTP $http_status"

# A queued deploy (202) has no response body, so its id is looked up in the loop below.
deploy_id="$(jq --raw-output '.id? // empty' <<<"${response%$'\n'*}" 2>/dev/null)" || deploy_id=''
if [[ -n "$deploy_id" ]]; then
  echo "Deploy $deploy_id started"
else
  echo 'Deploy accepted without an id, looking it up'
fi

last_status=''
failed_requests=0
deadline=$((SECONDS + deploy_timeout))

while ((SECONDS < deadline)); do
  status=''
  if [[ -z "$deploy_id" ]]; then
    if ids="$(list_commit_deploys)"; then
      failed_requests=0
      deploy_id="$(grep --invert-match --line-regexp --fixed-strings \
        --file=<(printf '%s\n' "$known_ids") <<<"$ids" | head -n 1)" || deploy_id=''
      if [[ -n "$deploy_id" ]]; then
        echo "Deploy $deploy_id found"
      fi
    else
      failed_requests=$((failed_requests + 1))
    fi
  elif status="$(render_curl --fail "$deploys_url/$deploy_id" | jq --exit-status --raw-output '.status')"; then
    failed_requests=0
  else
    status=''
    failed_requests=$((failed_requests + 1))
  fi

  ((failed_requests < max_failed_requests)) ||
    fail "$failed_requests Render API requests failed in a row; the deploy may still be running"

  if [[ -n "$status" && "$status" != "$last_status" ]]; then
    echo "Deploy $deploy_id: $status"
    last_status="$status"
  fi
  case "$status" in
    live) exit 0 ;;
    build_failed | update_failed | pre_deploy_failed | canceled | deactivated)
      fail "Deploy $deploy_id ended with status $status; see its logs in the Render dashboard"
      ;;
  esac
  sleep "$poll_interval"
done

fail "Deploy ${deploy_id:-(id not found)} was not live within $deploy_timeout seconds"
