#!/bin/sh
# Runs the repo's existing standalone test scripts (compile with tsc to a temp dir, then node). Writes logs + summary JSON.
cd "$(dirname "$0")/../../cal2save-app" || exit 1
OUT=../migration/reports/${1:-baseline}; mkdir -p "$OUT"; TMP=$(mktemp -d /tmp/c2s-tests.XXXXXX)
res=""
for t in test_apple_sign_in test_budget_acceptance test_sync_lists test_travel_budget test_stage0_data test_subscription_feed test_finances_port test_advisor_port test_client_info; do
  s=$(date +%s)
  node node_modules/typescript/bin/tsc scripts/$t.ts --outDir "$TMP" --module commonjs --target es2020 --skipLibCheck --esModuleInterop > "$OUT/$t.compile.log" 2>&1; cr=$?
  if [ $cr -eq 0 ]; then f=$(find "$TMP" -name "$t.js" | head -1); node "$f" > "$OUT/$t.log" 2>&1; rr=$?; else rr=NA; fi
  res="$res{\"test\":\"$t\",\"compile_exit\":$cr,\"run_exit\":\"$rr\",\"seconds\":$(( $(date +%s)-s ))},"
done
echo "{\"ran_at\":\"$(date -u +%FT%TZ)\",\"results\":[${res%,}]}" > "$OUT/existing_tests.json"; cat "$OUT/existing_tests.json"
