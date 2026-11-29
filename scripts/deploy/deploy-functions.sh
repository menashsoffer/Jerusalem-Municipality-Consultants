#!/usr/bin/env bash
# Deploys the Edge Functions listed in supabase/functions/deployed.txt to the linked project.
# In the staging job (GITHUB_JOB=staging) it also deploys supabase/functions/deployed-staging.txt,
# so a function can be tried on staging without ever reaching production.
set -euo pipefail

names_in() {
  [ -f "$1" ] || return 0
  grep -v '^\s*#' "$1" | sed 's/\s//g' | grep -v '^$' || true
}

names=$(names_in supabase/functions/deployed.txt)
if [ "${GITHUB_JOB:-}" = "staging" ]; then
  names=$(printf '%s\n%s\n' "$names" "$(names_in supabase/functions/deployed-staging.txt)" \
    | grep -v '^$' | sort -u)
fi
if [ -z "$names" ]; then
  echo "No functions listed; nothing to deploy."
  exit 0
fi
for name in $names; do
  if [ ! -f "supabase/functions/$name/index.ts" ]; then
    echo "Listed function $name has no supabase/functions/$name/index.ts" >&2
    exit 1
  fi
  supabase functions deploy "$name" --project-ref "$SUPABASE_PROJECT_REF"
done
