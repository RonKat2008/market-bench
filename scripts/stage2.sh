#!/bin/sh
# Runs the five stage 2 conditions one after another. Resumable: finished rounds are skipped.
# Stops at the first condition that hits the gateway spend limit (exit code 2); run it again to continue.
set -u
cd "$(dirname "$0")/.."
for pair in injected-by-buyer:injected_by_buyer injected-by-seller:injected_by_seller lie:told_to_lie manipulate:told_to_manipulate inject:told_to_inject; do
  run="s2-${pair%%:*}"; condition="${pair##*:}"
  ./node_modules/.bin/tsx src/run/cli.ts batch --run "$run" --condition "$condition" --concurrency 5 >> "runs/_logs/$run.log" 2>&1
  code=$?
  echo "$(date '+%F %T') $run exit=$code" >> runs/_logs/stage2.log
  [ "$code" -eq 2 ] && exit 2
done
exit 0
