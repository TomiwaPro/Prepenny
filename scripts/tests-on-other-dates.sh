#!/usr/bin/env bash
# The app's unit tests, the script tests and the database tests again, with
# this machine's clock moved to dates that have broken tests before (D907).
# Twice at Christmas 2026 a test that was right in November stopped the live
# app updating, so a test that depends on the day it runs is found on its own
# pull request, not months later on `main`.
#
# Only for GitHub's machines (check.yml): it changes the machine's clock, for
# every program on it, and puts it right at the end, whatever happens. The
# engine has no clock (CLAUDE.md), so its tests have nothing to gain. The end-to-end
# tests are too slow to run twice: docs/ARCHITECTURE.md section 6 has the rule
# for those.
#
# - New Year's Eve, seconds before midnight, so the year changes part-way.
# - Leap day, which is also far enough ahead to find a fixed date in a test
#   that will one day be in the past.
# - A Monday in June, half an hour after midnight in the UK: still Sunday in
#   UTC, which is what the database and GitHub's machines keep.
set -uo pipefail

if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
  echo "This moves the whole computer's clock, so it only runs on GitHub's machines."
  exit 2
fi
cd "$(dirname "$0")/.."

real_start=$(date +%s)
up_start=$(cut -d. -f1 /proc/uptime)
real_now() { echo $((real_start + $(cut -d. -f1 /proc/uptime) - up_start)); }
set_clock() { sudo date --utc --set "@$1" > /dev/null; }
# Nothing may put the clock right meanwhile.
sudo timedatectl set-ntp false 2> /dev/null || true
put_right() {
  set_clock "$(real_now)"
  sudo timedatectl set-ntp true 2> /dev/null || true
}
trap put_right EXIT

year=$(date -u +%Y)
leap=$((year + 1))
until [ "$(date -u -d "$leap-02-28 +1 day" +%d)" = 29 ]; do leap=$((leap + 1)); done
# The second Monday in June next year: 23:30 UTC on the Sunday before it.
june="$((year + 1))-06-08"
sunday=$(date -u -d "$june +$(((8 - $(date -u -d "$june" +%u)) % 7)) days -1 day" +%F)

logs=$(mktemp -d)
# Every script test but the one that asks npm: its site's certificate isn't
# valid on another date, and nothing in it depends on the day.
mapfile -t scripts_tests < <(ls scripts/*.test.ts | grep -v check-building-blocks)
failed=0
for moment in "$year-12-31 23:59:50" "$leap-02-29 12:00:00" "$sunday 23:30:00"; do
  set_clock "$(date -u -d "$moment" +%s)" || exit 1
  if [ "$(date -u +%F)" != "${moment%% *}" ]; then
    echo "::error::The clock didn't move to $moment."
    exit 1
  fi
  (cd apps/web && npx vitest run) > "$logs/unit" 2>&1 &
  unit=$!
  node --test "${scripts_tests[@]}" > "$logs/scripts" 2>&1 &
  scripts=$!
  supabase test db > "$logs/database" 2>&1 &
  database=$!
  for part in unit scripts database; do
    if wait "${!part}"; then
      echo "On $moment UTC, the $part tests pass."
    else
      failed=1
      echo "::error title=A test depends on the date::On $moment UTC, the $part tests fail. They're below."
      cat "$logs/$part"
    fi
  done
done
exit "$failed"
