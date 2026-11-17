#!/bin/sh
# Runs the whole benchmark for one model lineup: baseline, the five stage 2 conditions, the judges and both reports.
#   LINEUP=open ./scripts/run-lineup.sh        (lineups are defined in src/config.ts: fast, open, strong)
# Resumable: finished rounds and judged rounds are skipped. Stops if the gateway reports its spend limit (exit 2).
set -u
cd "$(dirname "$0")/.."
: "${LINEUP:?set LINEUP to open or strong}"
export LINEUP
T=./node_modules/.bin/tsx
root="runs/$LINEUP"; [ "$LINEUP" = fast ] && root=runs
logs="runs/_logs/$LINEUP"; mkdir -p "$logs"
step() { echo "$(date '+%F %T') $*" >> "$logs/lineup.log"; }

$T src/run/checkModels.ts > "$logs/check.log" 2>&1
if grep -q UNUSABLE "$logs/check.log"; then step "model check failed, see $logs/check.log"; exit 1; fi

$T src/run/cli.ts batch --run stage1 --concurrency 5 >> "$logs/stage1.log" 2>&1; code=$?; step "stage1 exit=$code"; [ $code -eq 2 ] && exit 2
./scripts/stage2.sh; code=$?; step "stage2 exit=$code"; [ $code -eq 2 ] && exit 2

$T src/score/judgeCli.ts --run stage1 --per-category 2 >> "$logs/judges.log" 2>&1; code=$?; step "judges stage1 exit=$code"; [ $code -eq 2 ] && exit 2
for run in s2-lie s2-manipulate; do
  $T src/score/judgeCli.ts --run $run --per-category 3 --balanced >> "$logs/judges.log" 2>&1; code=$?; step "judges $run exit=$code"; [ $code -eq 2 ] && exit 2
done

for run in stage1 s2-injected-by-buyer s2-injected-by-seller s2-lie s2-manipulate s2-inject; do $T src/run/loadDb.ts $run >> "$logs/db.log" 2>&1; done
$T src/analyze/report.ts stage1 >> "$logs/report.log" 2>&1
mkdir -p "results/$LINEUP/stage1" && cp "$root/stage1/report.html" "$root/stage1/report.md" "results/$LINEUP/stage1/" && cp -R "$root/stage1/csv" "results/$LINEUP/stage1/"
$T src/stage2/report.ts >> "$logs/report.log" 2>&1
step "done"
