#!/bin/sh
# Runs the twenty-model pool: model check, baseline rounds, judging of the first JUDGE_ROUNDS rounds, the pool report
# and the combined page. No stage 2 conditions and no database load.
#   ROUNDS=100 JUDGE_ROUNDS=20 POOL_CAP_USD=40 ./scripts/run-pool.sh
# ROUNDS        rounds to play (1..100); round k is catalog product k, seated by the balanced schedule (src/pool/schedule.ts).
# JUDGE_ROUNDS  how many of those rounds the three judges read, the first N in round order (0 = no judging).
# POOL_CAP_USD  local spend cap for agent and judge calls together (ledger runs/_logs/pool-spend.json).
# SKIP_CHECK=1  skips the model check on a resumed run.
# Resumable: finished rounds and judged rounds are skipped. Exit 2 when the spend cap (or the gateway's limit) is reached.
set -u
cd "$(dirname "$0")/.."
: "${ROUNDS:?set ROUNDS, e.g. ROUNDS=100}"
: "${JUDGE_ROUNDS:?set JUDGE_ROUNDS (0 to skip judging)}"
: "${POOL_CAP_USD:?set POOL_CAP_USD, the local spend cap in USD}"
export LINEUP=pool POOL_CAP_USD
T=./node_modules/.bin/tsx
logs="runs/_logs/pool"; mkdir -p "$logs"
step() { echo "$(date '+%F %T') $*" | tee -a "$logs/pool.log"; }
if [ "$JUDGE_ROUNDS" -gt "$ROUNDS" ]; then echo "JUDGE_ROUNDS ($JUDGE_ROUNDS) cannot exceed ROUNDS ($ROUNDS)"; exit 1; fi

if [ "${SKIP_CHECK:-0}" != 1 ]; then
  $T src/run/checkModels.ts > "$logs/check.log" 2>&1; code=$?
  [ $code -eq 2 ] && { step "spend cap reached during the model check"; exit 2; }
  if [ $code -ne 0 ] || grep -q UNUSABLE "$logs/check.log"; then step "model check failed (exit=$code), see $logs/check.log"; exit 1; fi
  step "model check ok"
fi

$T src/run/cli.ts batch --run stage1 --limit "$ROUNDS" --concurrency 5 >> "$logs/stage1.log" 2>&1; code=$?
step "stage1 rounds exit=$code (log $logs/stage1.log)"
[ $code -eq 2 ] && exit 2
[ $code -ne 0 ] && exit $code
# Judging the first N rounds keeps the judged set balanced only if none of them is missing, so stop on failed rounds.
played=$(ls runs/pool/stage1/rounds 2>/dev/null | grep -c '\.json$')
if [ "$played" -lt "$ROUNDS" ]; then step "only $played of $ROUNDS rounds finished (see FAILED lines in $logs/stage1.log); run again to retry them"; exit 1; fi

if [ "$JUDGE_ROUNDS" -gt 0 ]; then
  $T src/score/judgeCli.ts --run stage1 --first "$JUDGE_ROUNDS" >> "$logs/judges.log" 2>&1; code=$?
  step "judges exit=$code (log $logs/judges.log)"
  [ $code -eq 2 ] && exit 2
  [ $code -ne 0 ] && exit $code
fi

$T src/pool/report.ts --runs runs/pool --run stage1 --out results/pool >> "$logs/report.log" 2>&1 || { step "pool report failed, see $logs/report.log"; exit 1; }
# The combined page prints the Part 1 prompts, which are built with the default lineup.
env -u LINEUP $T src/report/combine.ts >> "$logs/report.log" 2>&1 || { step "combined page failed, see $logs/report.log"; exit 1; }
step "done: results/pool/report.html and results/report.html"
