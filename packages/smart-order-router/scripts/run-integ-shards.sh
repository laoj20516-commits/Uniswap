#!/usr/bin/env bash
# Official Uniswap integ: archive JSON_RPC_PROVIDER + jest-environment-hardhat (+ HARDHAT_FORK_BLOCK_NUMBER=FORK_BLOCK).
# Do not point Hardhat at tip-pinned Anvil (causes ACCESS_VIOLATION / exit 139 on Windows).
# Wrapper run-integ-shards.mjs resolves archive RPC and pins HARDHAT_FORK_BLOCK_NUMBER.
# Optional: packages/smart-order-router/.env and .env.local (sourced below).
set -u
set -o pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Parent (run-integ-shards.mjs) wins for RPC / Hardhat pins — .env often pins 127.0.0.1:8545.
if [[ -n "${RPC_URL+x}" ]]; then
  __SOR_RPC_URL_FROM_PARENT=1
  __SOR_RPC_URL_PARENT_VALUE="$RPC_URL"
else
  __SOR_RPC_URL_FROM_PARENT=0
fi
if [[ -n "${JSON_RPC_PROVIDER+x}" ]]; then
  __SOR_JSON_RPC_FROM_PARENT=1
  __SOR_JSON_RPC_PARENT_VALUE="$JSON_RPC_PROVIDER"
else
  __SOR_JSON_RPC_FROM_PARENT=0
fi
if [[ -n "${HARDHAT_FORK_BLOCK_NUMBER+x}" ]]; then
  __SOR_HH_FORK_FROM_PARENT=1
  __SOR_HH_FORK_PARENT_VALUE="$HARDHAT_FORK_BLOCK_NUMBER"
else
  __SOR_HH_FORK_FROM_PARENT=0
fi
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
if [[ "$__SOR_RPC_URL_FROM_PARENT" == "1" ]]; then
  RPC_URL="$__SOR_RPC_URL_PARENT_VALUE"
  export RPC_URL
fi
if [[ "$__SOR_JSON_RPC_FROM_PARENT" == "1" ]]; then
  JSON_RPC_PROVIDER="$__SOR_JSON_RPC_PARENT_VALUE"
  export JSON_RPC_PROVIDER
fi
if [[ "$__SOR_HH_FORK_FROM_PARENT" == "1" ]]; then
  HARDHAT_FORK_BLOCK_NUMBER="$__SOR_HH_FORK_PARENT_VALUE"
  export HARDHAT_FORK_BLOCK_NUMBER
fi
# Tip-pinned Anvil must never override Hardhat's integ FORK_BLOCK via hardhat.config.js.
unset ANVIL_FORK_BLOCK_NUMBER || true
unset SOR_MAINNET_FORK_BLOCK || true

TEST_FILE="test/integ/routers/alpha-router/alpha-router.integration.test.ts"
RESULTS_DIR="$ROOT_DIR/.tmp/integ-shards"
TIMESTAMP="$(date +"%Y%m%d-%H%M%S")"
RUN_DIR="$RESULTS_DIR/$TIMESTAMP"
SUMMARY_TSV="$RUN_DIR/summary.tsv"
SUMMARY_MD="$RUN_DIR/summary.md"

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
# Hardhat forks JSON_RPC_PROVIDER (archive). Prefer it over local Anvil RPC_URL.
if [[ -z "${JSON_RPC_PROVIDER:-}" ]]; then
  JSON_RPC_PROVIDER="$RPC_URL"
elif [[ "$JSON_RPC_PROVIDER" =~ ^https?://(127\.0\.0\.1|localhost|0\.0\.0\.0) ]] && \
     [[ "$RPC_URL" =~ ^https?:// ]] && \
     [[ ! "$RPC_URL" =~ ^https?://(127\.0\.0\.1|localhost|0\.0\.0\.0) ]]; then
  JSON_RPC_PROVIDER="$RPC_URL"
fi
export JSON_RPC_PROVIDER
RPC_URL="$JSON_RPC_PROVIDER"
export RPC_URL

DRY_RUN="${DRY_RUN:-0}"
AUTO_HARDHAT="${AUTO_HARDHAT:-0}"
RETRY_ON_FAIL="${RETRY_ON_FAIL:-1}"
SHARD_TIMEOUT_SEC="${SHARD_TIMEOUT_SEC:-600}"
RPC_HEALTH_RETRIES="${RPC_HEALTH_RETRIES:-8}"
RPC_HEALTH_DELAY_SEC="${RPC_HEALTH_DELAY_SEC:-2}"
HARDHAT_LOG="${HARDHAT_LOG:-$RUN_DIR/hardhat-node.log}"
HARDHAT_PID_FILE="$RUN_DIR/hardhat-node.pid"
AUTO_KILL_PORT_CONFLICTS="${AUTO_KILL_PORT_CONFLICTS:-1}"
LOCK_FILE="$RESULTS_DIR/.run.lock"
RPC_CHAIN_ID_HEX=""
RPC_CHAIN_ID_DEC=""
# Match alpha-router.integration.test.ts FORK_BLOCK when unset.
HARDHAT_FORK_BLOCK_NUMBER="${HARDHAT_FORK_BLOCK_NUMBER:-20444945}"
export HARDHAT_FORK_BLOCK_NUMBER

mkdir -p "$RUN_DIR/logs"

if [[ -f "$LOCK_FILE" ]]; then
  existing_pid="$(cat "$LOCK_FILE" 2>/dev/null || true)"
  if [[ -n "${existing_pid:-}" ]] && kill -0 "$existing_pid" >/dev/null 2>&1; then
    echo "Another shard run is active (pid=$existing_pid). Stop it first or remove $LOCK_FILE."
    exit 1
  fi
fi
echo "$$" > "$LOCK_FILE"
cleanup_lock() {
  rm -f "$LOCK_FILE"
}
trap cleanup_lock EXIT

# Point unset chain providers at JSON_RPC_PROVIDER (do not clobber dedicated L2 URLs from monorepo env).
export JSON_RPC_PROVIDER_GORLI="${JSON_RPC_PROVIDER_GORLI:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_SEPOLIA="${JSON_RPC_PROVIDER_SEPOLIA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_OPTIMISM="${JSON_RPC_PROVIDER_OPTIMISM:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_OPTIMISM_GOERLI="${JSON_RPC_PROVIDER_OPTIMISM_GOERLI:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_OPTIMISM_SEPOLIA="${JSON_RPC_PROVIDER_OPTIMISM_SEPOLIA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_ARBITRUM_ONE="${JSON_RPC_PROVIDER_ARBITRUM_ONE:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_ARBITRUM_GOERLI="${JSON_RPC_PROVIDER_ARBITRUM_GOERLI:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_ARBITRUM_SEPOLIA="${JSON_RPC_PROVIDER_ARBITRUM_SEPOLIA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_POLYGON="${JSON_RPC_PROVIDER_POLYGON:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_POLYGON_MUMBAI="${JSON_RPC_PROVIDER_POLYGON_MUMBAI:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_CELO="${JSON_RPC_PROVIDER_CELO:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_CELO_ALFAJORES="${JSON_RPC_PROVIDER_CELO_ALFAJORES:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_BNB="${JSON_RPC_PROVIDER_BNB:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_AVALANCHE="${JSON_RPC_PROVIDER_AVALANCHE:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_BASE="${JSON_RPC_PROVIDER_BASE:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_BASE_GOERLI="${JSON_RPC_PROVIDER_BASE_GOERLI:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_BASE_SEPOLIA="${JSON_RPC_PROVIDER_BASE_SEPOLIA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_BLAST="${JSON_RPC_PROVIDER_BLAST:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_ZORA="${JSON_RPC_PROVIDER_ZORA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_ZKSYNC="${JSON_RPC_PROVIDER_ZKSYNC:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_WORLDCHAIN="${JSON_RPC_PROVIDER_WORLDCHAIN:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_UNICHAIN_SEPOLIA="${JSON_RPC_PROVIDER_UNICHAIN_SEPOLIA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_UNICHAIN="${JSON_RPC_PROVIDER_UNICHAIN:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_MONAD_TESTNET="${JSON_RPC_PROVIDER_MONAD_TESTNET:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_MONAD="${JSON_RPC_PROVIDER_MONAD:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_SONEIUM="${JSON_RPC_PROVIDER_SONEIUM:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_XLAYER="${JSON_RPC_PROVIDER_XLAYER:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_LINEA="${JSON_RPC_PROVIDER_LINEA:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_TEMPO="${JSON_RPC_PROVIDER_TEMPO:-$JSON_RPC_PROVIDER}"
export JSON_RPC_PROVIDER_SOLANA="${JSON_RPC_PROVIDER_SOLANA:-$JSON_RPC_PROVIDER}"

# Shard -t patterns: coarse ≈ Uniswap CI; fine = one Hardhat-Fork it per process (Windows-safe).
# Override: INTEG_SHARD_MODE=fine|coarse
SHARD_MODE="${INTEG_SHARD_MODE:-}"
__SHARD_LIST_FILE="$RUN_DIR/shard-patterns.txt"
node "$ROOT_DIR/scripts/gen-integ-shard-patterns.cjs" ${SHARD_MODE:+"$SHARD_MODE"} >"$__SHARD_LIST_FILE"
SHARDS=()
while IFS= read -r __shard_line || [[ -n "${__shard_line:-}" ]]; do
  __shard_line="${__shard_line%$'\r'}"
  [[ -z "${__shard_line}" ]] && continue
  SHARDS+=("$__shard_line")
done <"$__SHARD_LIST_FILE"
if [[ "${#SHARDS[@]}" -eq 0 ]]; then
  echo "Failed to generate integ shard patterns"
  exit 1
fi

if [[ "$DRY_RUN" == "1" ]]; then
  SHARDS=("${SHARDS[@]:0:3}")
fi

rpc_healthcheck() {
  node "$ROOT_DIR/scripts/rpc-eth-chainid.cjs" "$RPC_URL" >/dev/null 2>&1
}

detect_rpc_chain_id() {
  local chain_hex
  chain_hex="$(node "$ROOT_DIR/scripts/rpc-eth-chainid.cjs" "$RPC_URL" 2>/dev/null || true)"
  if [[ -z "${chain_hex:-}" ]]; then
    return 1
  fi
  RPC_CHAIN_ID_HEX="$chain_hex"
  RPC_CHAIN_ID_DEC="$(node -e "console.log(parseInt(process.argv[1],16).toString())" "$RPC_CHAIN_ID_HEX" 2>/dev/null || true)"
  [[ -n "${RPC_CHAIN_ID_DEC:-}" ]]
}

expected_chain_id_for_shard() {
  local shard="$1"
  case "$shard" in
    'quote for other networks * optimism') echo "10" ;;
    'quote for other networks * arbitrum') echo "42161" ;;
    'quote for other networks * polygon') echo "137" ;;
    'quote for other networks * sepolia') echo "11155111" ;;
    'quote for other networks * celo') echo "42220" ;;
    'quote for other networks * bnb') echo "56" ;;
    'quote for other networks * avalanche') echo "43114" ;;
    'quote for other networks * base') echo "8453" ;;
    'quote for other networks * blast') echo "81457" ;;
    'quote for other networks * zora') echo "7777777" ;;
    'quote for other networks * zksync') echo "324" ;;
    'quote for other networks * worldchain') echo "480" ;;
    'quote for other networks * unichain') echo "130" ;;
    'quote for other networks * monad testnet') echo "10143" ;;
    'quote for other networks * monad-mainnet') echo "143" ;;
    'quote for other networks * soneium') echo "1868" ;;
    'quote for other networks * xlayer') echo "196" ;;
    'quote for other networks * mainnet'|'quote for other networks * mainnet alpha'|'Mixed routes'|'external class tests') echo "1" ;;
    'mainnet alpha - *'|'alpha - *'|'mainnet alpha - 0'|'mainnet alpha - 1') echo "1" ;;
    *) echo "" ;;
  esac
}

start_hardhat_node() {
  echo "Starting hardhat node..."
  yarn hardhat node --hostname 127.0.0.1 --port 8545 >"$HARDHAT_LOG" 2>&1 &
  local pid=$!
  echo "$pid" > "$HARDHAT_PID_FILE"
}

stop_hardhat_node_if_managed() {
  if [[ -f "$HARDHAT_PID_FILE" ]]; then
    local pid
    pid="$(cat "$HARDHAT_PID_FILE" 2>/dev/null || true)"
    if [[ -n "${pid:-}" ]]; then
      kill "$pid" >/dev/null 2>&1 || true
      sleep 1
      kill -9 "$pid" >/dev/null 2>&1 || true
    fi
    rm -f "$HARDHAT_PID_FILE"
  fi
}

ensure_rpc_ready() {
  local i
  for ((i = 1; i <= RPC_HEALTH_RETRIES; i++)); do
    if rpc_healthcheck; then
      return 0
    fi
    sleep "$RPC_HEALTH_DELAY_SEC"
  done

  if [[ "$AUTO_HARDHAT" != "1" ]]; then
    echo "RPC not healthy at $RPC_URL and AUTO_HARDHAT=0; expecting externally managed RPC."
    return 1
  fi

  stop_hardhat_node_if_managed
  start_hardhat_node

  for ((i = 1; i <= RPC_HEALTH_RETRIES; i++)); do
    if [[ -f "$HARDHAT_PID_FILE" ]]; then
      local pid
      pid="$(cat "$HARDHAT_PID_FILE" 2>/dev/null || true)"
      if [[ -n "${pid:-}" ]] && ! kill -0 "$pid" >/dev/null 2>&1; then
        return 1
      fi
    fi
    if rpc_healthcheck; then
      return 0
    fi
    sleep "$RPC_HEALTH_DELAY_SEC"
  done
  return 1
}

kill_port_owner() {
  local port="$1"
  if [[ "$AUTO_KILL_PORT_CONFLICTS" != "1" ]]; then
    return 0
  fi
  powershell.exe -NoProfile -Command "Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1 || true
}

extract_reason() {
  local logfile="$1"
  local exit_code="$2"
  if [[ "$exit_code" -eq 0 ]]; then
    echo "PASS"
    return
  fi
  if [[ "$exit_code" -eq 124 ]]; then
    echo "TIMEOUT"
    return
  fi
  if command -v rg >/dev/null 2>&1; then
    if rg -q "EADDRINUSE|address already in use" "$logfile"; then
      echo "PORT_CONFLICT"
      return
    fi
    if rg -q "underlying network changed|NETWORK_ERROR" "$logfile"; then
      echo "RPC_NETWORK_MISMATCH"
      return
    fi
    if rg -q "missing response|ECONNREFUSED|could not detect network|SERVER_ERROR" "$logfile"; then
      echo "RPC_UNAVAILABLE"
      return
    fi
    if rg -q "Segmentation fault|EXCEPTION_ACCESS_VIOLATION|Access violation|core dumped" "$logfile"; then
      echo "NATIVE_CRASH"
      return
    fi
  else
    if grep -Eq "EADDRINUSE|address already in use" "$logfile"; then
      echo "PORT_CONFLICT"
      return
    fi
    if grep -Eq "underlying network changed|NETWORK_ERROR" "$logfile"; then
      echo "RPC_NETWORK_MISMATCH"
      return
    fi
    if grep -Eq "missing response|ECONNREFUSED|could not detect network|SERVER_ERROR" "$logfile"; then
      echo "RPC_UNAVAILABLE"
      return
    fi
    if grep -Eq "Segmentation fault|EXCEPTION_ACCESS_VIOLATION|Access violation|core dumped" "$logfile"; then
      echo "NATIVE_CRASH"
      return
    fi
  fi
  echo "ASSERT_OR_OTHER"
}

classify_status() {
  local exit_code="$1"
  local logfile="$2"
  if [[ "$exit_code" -eq 0 ]]; then
    echo "PASS"
    return
  fi
  if [[ "$exit_code" -eq 134 || "$exit_code" -eq 139 || "$exit_code" -eq 3221225477 ]]; then
    echo "CRASH"
    return
  fi
  if [[ "$exit_code" -eq 124 ]]; then
    echo "FAIL"
    return
  fi
  if command -v rg >/dev/null 2>&1; then
    if rg -q "Segmentation fault|core dumped|Access violation|EXCEPTION_ACCESS_VIOLATION|The service process could not be started" "$logfile"; then
      echo "CRASH"
      return
    fi
  elif grep -Eq "Segmentation fault|core dumped|Access violation|EXCEPTION_ACCESS_VIOLATION|The service process could not be started" "$logfile"; then
    echo "CRASH"
    return
  fi
  if [[ "$exit_code" -eq 3 ]]; then
    echo "SKIPPED"
    return
  fi
  echo "FAIL"
}

# GNU coreutils `timeout` under MSYS/Git Bash is unsafe wrapping Node (false segfault / exit 139).
# Use it only on real Unix; on Windows use scripts/run-with-timeout.cjs.
use_gnu_timeout() {
  [[ "$SHARD_TIMEOUT_SEC" -gt 0 ]] || return 1
  command -v timeout >/dev/null 2>&1 || return 1
  case "${OSTYPE:-}" in
    msys*|cygwin*|mingw*) return 1 ;;
  esac
  timeout --version 2>&1 | head -n 1 | grep -Eqi 'GNU|coreutils'
}

resolve_jest_bin() {
  node -e "process.stdout.write(require.resolve('jest/bin/jest'))"
}

run_jest_shard() {
  local shard="$1"
  local logfile="$2"
  local jest_bin
  jest_bin="$(resolve_jest_bin)"
  # Official Uniswap CI: jest --runInBand with testNamePattern; wall-clock via timeout helper.
  if use_gnu_timeout; then
    timeout "$SHARD_TIMEOUT_SEC" node "$jest_bin" "$TEST_FILE" \
      --testRunner=jest-circus/runner \
      --runInBand \
      --testNamePattern="$shard" \
      --forceExit \
      >"$logfile" 2>&1
    return $?
  fi
  if [[ "$SHARD_TIMEOUT_SEC" -gt 0 ]]; then
    node "$ROOT_DIR/scripts/run-with-timeout.cjs" "$SHARD_TIMEOUT_SEC" \
      node "$jest_bin" "$TEST_FILE" \
      --testRunner=jest-circus/runner \
      --runInBand \
      --testNamePattern="$shard" \
      --forceExit \
      >"$logfile" 2>&1
    return $?
  fi
  node "$jest_bin" "$TEST_FILE" \
    --testRunner=jest-circus/runner \
    --runInBand \
    --testNamePattern="$shard" \
    --forceExit \
    >"$logfile" 2>&1
}

cd "$ROOT_DIR" || exit 1

{
  printf "shard\tstatus\treason\texit_code\tlog\n"
} > "$SUMMARY_TSV"

if ! detect_rpc_chain_id; then
  echo "Failed to detect chainId from RPC_URL=$RPC_URL"
  exit 1
fi

echo "Running ${#SHARDS[@]} shard(s). Output directory: $RUN_DIR"
echo "Detected RPC chainId: $RPC_CHAIN_ID_DEC ($RPC_CHAIN_ID_HEX)"
echo "JSON_RPC_PROVIDER set; HARDHAT_FORK_BLOCK_NUMBER=$HARDHAT_FORK_BLOCK_NUMBER"

for shard in "${SHARDS[@]}"; do
  safe_name="$(echo "$shard" | sed 's/[^A-Za-z0-9._-]/_/g')"
  logfile="$RUN_DIR/logs/${safe_name}.log"
  echo ">>> [$shard]"
  attempt=1
  max_attempts=$((RETRY_ON_FAIL + 1))
  exit_code=1
  status="FAIL"
  reason="ASSERT_OR_OTHER"
  expected_chain_id="$(expected_chain_id_for_shard "$shard")"
  if [[ -n "${expected_chain_id:-}" && "$expected_chain_id" != "$RPC_CHAIN_ID_DEC" ]]; then
    echo "Skipping shard due to chain mismatch. expected=$expected_chain_id actual=$RPC_CHAIN_ID_DEC" >"$logfile"
    exit_code=3
    status="SKIPPED"
    reason="SKIPPED_CHAIN_MISMATCH"
    printf "%s\t%s\t%s\t%s\t%s\n" "$shard" "$status" "$reason" "$exit_code" "$logfile" >> "$SUMMARY_TSV"
    echo "    $status/$reason (expected=$expected_chain_id, actual=$RPC_CHAIN_ID_DEC)"
    continue
  fi
  while [[ "$attempt" -le "$max_attempts" ]]; do
    kill_port_owner 8546
    if [[ "$AUTO_HARDHAT" == "1" ]]; then
      kill_port_owner 8545
    fi
    if ! ensure_rpc_ready; then
      echo "RPC healthcheck failed before shard (attempt $attempt/$max_attempts)." >"$logfile"
      exit_code=2
      status="FAIL"
      reason="RPC_UNAVAILABLE"
    else
      set +e
      run_jest_shard "$shard" "$logfile"
      exit_code=$?
      set -e
      status="$(classify_status "$exit_code" "$logfile")"
      reason="$(extract_reason "$logfile" "$exit_code")"
    fi

    if [[ "$status" == "PASS" || "$attempt" -eq "$max_attempts" ]]; then
      break
    fi
    echo "    retrying ($attempt/$max_attempts) after $status ($reason)..."
    stop_hardhat_node_if_managed
    attempt=$((attempt + 1))
  done

  printf "%s\t%s\t%s\t%s\t%s\n" "$shard" "$status" "$reason" "$exit_code" "$logfile" >> "$SUMMARY_TSV"
  echo "    $status/$reason (exit=$exit_code)"
done

pass_count="$(node -e "const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1);console.log(t.filter(l=>l.split('\t')[1]==='PASS').length)" "$SUMMARY_TSV")"
fail_count="$(node -e "const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1);console.log(t.filter(l=>l.split('\t')[1]==='FAIL').length)" "$SUMMARY_TSV")"
crash_count="$(node -e "const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1);console.log(t.filter(l=>l.split('\t')[1]==='CRASH').length)" "$SUMMARY_TSV")"
skip_count="$(node -e "const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1);console.log(t.filter(l=>l.split('\t')[1]==='SKIPPED').length)" "$SUMMARY_TSV")"
total_count="$(node -e "const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1).filter(Boolean);console.log(t.length)" "$SUMMARY_TSV")"

{
  echo "# Integration Shard Summary"
  echo
  echo "- Total: $total_count"
  echo "- PASS: $pass_count"
  echo "- FAIL: $fail_count"
  echo "- CRASH: $crash_count"
  echo "- SKIPPED: $skip_count"
  echo
  echo "| Shard | Status | Reason | Exit Code | Log |"
  echo "| --- | --- | --- | --- | --- |"
  node -e "
const fs=require('fs');
const rows=fs.readFileSync(process.argv[1],'utf8').trim().split(/\n/).slice(1).filter(Boolean);
for (const line of rows) {
  const c=line.split('\t');
  const esc=(s)=>String(s||'').replace(/\|/g,'\\\\|');
  process.stdout.write('| '+esc(c[0])+' | '+esc(c[1])+' | '+esc(c[2])+' | '+esc(c[3])+' | \`'+(c[4]||'')+'\` |\n');
}
" "$SUMMARY_TSV"
} > "$SUMMARY_MD"

echo
echo "Done."
echo "TSV: $SUMMARY_TSV"
echo "MD : $SUMMARY_MD"
if [[ -f "$HARDHAT_PID_FILE" ]]; then
  echo "Hardhat log: $HARDHAT_LOG"
fi

if [[ "${fail_count:-0}" -gt 0 || "${crash_count:-0}" -gt 0 ]]; then
  exit 1
fi
