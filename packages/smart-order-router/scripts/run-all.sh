#!/usr/bin/env bash
# Keep in sync with scripts/run-all.mjs (same steps, env flags, exit rules).
#
# Integ shards (yarn integ-test:sharded → run-integ-shards.mjs):
# - Shards match tests to a chainId (e.g. mainnet = 1). Plain local Anvil defaults to 31337, so you
#   get SKIPPED_CHAIN_MISMATCH unless RPC_URL matches that shard’s chain (or use a mainnet fork).
# - For a local mainnet fork: set ANVIL_FORK_URL or ETH_RPC_URL / MAINNET_RPC_URL, or point RPC_URL
#   at a running fork / remote node for the target chain.
# - AUTO_ANVIL=0 disables auto-starting Anvil; INTEG_SHARDS_REQUIRE_RPC=1 makes missing RPC exit 1.
# - RUN_INTEG_SHARDED=0 skips the integ step entirely.
# - Optional: packages/smart-order-router/.env and .env.local (sourced below).
set -u
set -o pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi
if [[ -f "$ROOT_DIR/.env.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env.local"
  set +a
fi
RESULTS_DIR="$ROOT_DIR/.tmp/run-all"
TIMESTAMP="$(date +"%Y%m%d-%H%M%S")"
RUN_DIR="$RESULTS_DIR/$TIMESTAMP"
LOG_DIR="$RUN_DIR/logs"
SUMMARY_TSV="$RUN_DIR/summary.tsv"
SUMMARY_MD="$RUN_DIR/summary.md"

RUN_BUILD="${RUN_BUILD:-1}"
RUN_TYPECHECK="${RUN_TYPECHECK:-1}"
RUN_LINT="${RUN_LINT:-1}"
RUN_GENERATE_TYPES="${RUN_GENERATE_TYPES:-1}"
RUN_UNIT="${RUN_UNIT:-1}"
RUN_CLI_SMOKE="${RUN_CLI_SMOKE:-1}"
RUN_INTEG_SHARDED="${RUN_INTEG_SHARDED:-1}"
STOP_ON_FAIL="${STOP_ON_FAIL:-0}"
CLI_SMOKE_COMMAND="${CLI_SMOKE_COMMAND:-node ./bin/cli --help}"

mkdir -p "$LOG_DIR"

step_status() {
  local exit_code="$1"
  if [[ "$exit_code" -eq 0 ]]; then
    echo "PASS"
  elif [[ "$exit_code" -eq 3 ]]; then
    echo "SKIPPED"
  else
    echo "FAIL"
  fi
}

run_step() {
  local name="$1"
  local enabled="$2"
  local cmd="$3"
  local logfile="$LOG_DIR/${name}.log"

  if [[ "$enabled" != "1" ]]; then
    printf "%s\t%s\t%s\t%s\n" "$name" "SKIPPED" "3" "$logfile" >> "$SUMMARY_TSV"
    echo ">>> [$name] SKIPPED (disabled)" >&2
    echo "Step disabled by env var." > "$logfile"
    return 0
  fi

  echo ">>> [$name] RUNNING"
  set +e
  bash -lc "cd \"$ROOT_DIR\" && $cmd" >"$logfile" 2>&1
  local exit_code=$?
  set -e
  local status
  status="$(step_status "$exit_code")"
  printf "%s\t%s\t%s\t%s\n" "$name" "$status" "$exit_code" "$logfile" >> "$SUMMARY_TSV"
  echo "    $status (exit=$exit_code)" >&2

  if [[ "$STOP_ON_FAIL" == "1" && "$status" == "FAIL" ]]; then
    echo "Stopping early because STOP_ON_FAIL=1 and step [$name] failed." >&2
    return 99
  fi
  return 0
}

cd "$ROOT_DIR" || exit 1

{
  printf "step\tstatus\texit_code\tlog\n"
} > "$SUMMARY_TSV"

printf '\n%s\n' "Run-all started. Output directory: $RUN_DIR" >&2

run_step "build" "$RUN_BUILD" "yarn build" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "typecheck" "$RUN_TYPECHECK" "yarn typecheck" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "lint" "$RUN_LINT" "yarn lint" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "generate-types" "$RUN_GENERATE_TYPES" "yarn generate-types" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "unit-test" "$RUN_UNIT" "yarn test" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "cli-smoke" "$RUN_CLI_SMOKE" "$CLI_SMOKE_COMMAND" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

run_step "integ-sharded" "$RUN_INTEG_SHARDED" "yarn integ-test:sharded" || exit_code=$?
if [[ "${exit_code:-0}" -eq 99 ]]; then exit 1; fi

pass_count="$(awk -F '\t' 'NR>1 && $2=="PASS"{c++} END{print c+0}' "$SUMMARY_TSV")"
fail_count="$(awk -F '\t' 'NR>1 && $2=="FAIL"{c++} END{print c+0}' "$SUMMARY_TSV")"
skip_count="$(awk -F '\t' 'NR>1 && $2=="SKIPPED"{c++} END{print c+0}' "$SUMMARY_TSV")"
total_count="$(awk -F '\t' 'NR>1{c++} END{print c+0}' "$SUMMARY_TSV")"

{
  echo "# Smart Order Router Run-All Summary"
  echo
  echo "- Total steps: $total_count"
  echo "- PASS: $pass_count"
  echo "- FAIL: $fail_count"
  echo "- SKIPPED: $skip_count"
  echo
  echo "| Step | Status | Exit Code | Log |"
  echo "| --- | --- | --- | --- |"
  awk -F '\t' 'NR>1 { printf("| %s | %s | %s | `%s` |\n", $1, $2, $3, $4) }' "$SUMMARY_TSV"
} > "$SUMMARY_MD"

echo >&2
echo "Done." >&2
echo "TSV: $SUMMARY_TSV" >&2
echo "MD : $SUMMARY_MD" >&2

if [[ "${fail_count:-0}" -gt 0 ]]; then
  exit 1
fi
