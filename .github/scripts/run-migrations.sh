#!/usr/bin/env bash
# Runs the pending migrations of the built api (the migration:run script without its
# build). The TypeORM CLI prints the whole driver error, which can quote row values, and
# the Actions log is public. So its output goes to a temporary file, and a failure prints
# only the error code and schema object names.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../apps/api"

log="$(mktemp)"
trap 'rm -f "$log"' EXIT

if NO_COLOR=1 pnpm exec typeorm migration:run -d dist/database/data-source.js >"$log" 2>&1; then
  echo 'Database migrations are up to date.'
  exit 0
fi

echo 'Database migrations failed.'

# Our logger names the failed migration before the CLI prints the raw error, so nothing
# after that heading is trusted. The name must also be a migration class of this repo.
migration="$(sed '/^Error during migration run:/,$d' "$log" |
  sed -nE "s/^  migration: '([A-Za-z0-9]+)',?\$/\1/p" | tail -n 1)"
if [[ -n "$migration" ]] &&
  grep -qE "^export class $migration implements" src/database/migrations/*.ts; then
  echo "migration: $migration"
fi

# The raw error message, which can span lines, always comes before the stack frames.
# After the last frame there are only escaped "key: 'value'" lines, so row data cannot
# forge a line there. Every new frame discards what was collected before it.
awk '
  /^ +at / { framed = 1; split("", found); next }
  framed && /^ +code: \047[A-Z0-9_]+\047,?$/ { found["code"] = $2 }
  framed && /^ +(table|column|constraint): \047[A-Za-z0-9_]+\047,?$/ {
    found[substr($1, 1, length($1) - 1)] = $2
  }
  END {
    count = split("code table column constraint", names, " ")
    for (i = 1; i <= count; i++) {
      if (names[i] in found) {
        gsub(/[\047,]/, "", found[names[i]])
        print names[i] ": " found[names[i]]
      }
    }
  }
' "$log"

echo '::error::Migrations failed. The full error is withheld because it can contain user data.'
exit 1
