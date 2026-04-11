#!/usr/bin/env bash
# Shards expect a chainId matching the RPC (see expected_chain_id_for_shard). Plain Anvil → 31337;
# most shards skip (SKIPPED_CHAIN_MISMATCH) unless RPC_URL points at that chain or a fork (chainId 1 for mainnet).
# Wrapper run-integ-shards.mjs can start `anvil --fork-url` when ANVIL_FORK_URL / ETH_RPC_URL / MAINNET_RPC_URL is set.
# Optional: packages/smart-order-router/.env and .env.local (sourced below).
set -u
set -o pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# If the parent (run-integ-shards.mjs) set RPC_URL — e.g. AUTO_ANVIL moved to an alternate port —
# do not let .env / .env.local overwrite it (those often pin 127.0.0.1:8545).
if [[ -n "${RPC_URL+x}" ]]; then
  __SOR_RPC_URL_FROM_PARENT=1
  __SOR_RPC_URL_PARENT_VALUE="$RPC_URL"
else
  __SOR_RPC_URL_FROM_PARENT=0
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
TEST_FILE="test/integ/routers/alpha-router/alpha-router.integration.test.ts"
RESULTS_DIR="$ROOT_DIR/.tmp/integ-shards"
TIMESTAMP="$(date +"%Y%m%d-%H%M%S")"
RUN_DIR="$RESULTS_DIR/$TIMESTAMP"
SUMMARY_TSV="$RUN_DIR/summary.tsv"
SUMMARY_MD="$RUN_DIR/summary.md"

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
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

# Point all known RPC env vars to one endpoint unless caller overrides.
export JSON_RPC_PROVIDER="${JSON_RPC_PROVIDER:-$RPC_URL}"
export JSON_RPC_PROVIDER_GORLI="${JSON_RPC_PROVIDER_GORLI:-$RPC_URL}"
export JSON_RPC_PROVIDER_SEPOLIA="${JSON_RPC_PROVIDER_SEPOLIA:-$RPC_URL}"
export JSON_RPC_PROVIDER_OPTIMISM="${JSON_RPC_PROVIDER_OPTIMISM:-$RPC_URL}"
export JSON_RPC_PROVIDER_OPTIMISM_GOERLI="${JSON_RPC_PROVIDER_OPTIMISM_GOERLI:-$RPC_URL}"
export JSON_RPC_PROVIDER_OPTIMISM_SEPOLIA="${JSON_RPC_PROVIDER_OPTIMISM_SEPOLIA:-$RPC_URL}"
export JSON_RPC_PROVIDER_ARBITRUM_ONE="${JSON_RPC_PROVIDER_ARBITRUM_ONE:-$RPC_URL}"
export JSON_RPC_PROVIDER_ARBITRUM_GOERLI="${JSON_RPC_PROVIDER_ARBITRUM_GOERLI:-$RPC_URL}"
export JSON_RPC_PROVIDER_ARBITRUM_SEPOLIA="${JSON_RPC_PROVIDER_ARBITRUM_SEPOLIA:-$RPC_URL}"
export JSON_RPC_PROVIDER_POLYGON="${JSON_RPC_PROVIDER_POLYGON:-$RPC_URL}"
export JSON_RPC_PROVIDER_POLYGON_MUMBAI="${JSON_RPC_PROVIDER_POLYGON_MUMBAI:-$RPC_URL}"
export JSON_RPC_PROVIDER_CELO="${JSON_RPC_PROVIDER_CELO:-$RPC_URL}"
export JSON_RPC_PROVIDER_CELO_ALFAJORES="${JSON_RPC_PROVIDER_CELO_ALFAJORES:-$RPC_URL}"
export JSON_RPC_PROVIDER_BNB="${JSON_RPC_PROVIDER_BNB:-$RPC_URL}"
export JSON_RPC_PROVIDER_AVALANCHE="${JSON_RPC_PROVIDER_AVALANCHE:-$RPC_URL}"
export JSON_RPC_PROVIDER_BASE="${JSON_RPC_PROVIDER_BASE:-$RPC_URL}"
export JSON_RPC_PROVIDER_BASE_GOERLI="${JSON_RPC_PROVIDER_BASE_GOERLI:-$RPC_URL}"
export JSON_RPC_PROVIDER_BASE_SEPOLIA="${JSON_RPC_PROVIDER_BASE_SEPOLIA:-$RPC_URL}"
export JSON_RPC_PROVIDER_BLAST="${JSON_RPC_PROVIDER_BLAST:-$RPC_URL}"
export JSON_RPC_PROVIDER_ZORA="${JSON_RPC_PROVIDER_ZORA:-$RPC_URL}"
export JSON_RPC_PROVIDER_ZKSYNC="${JSON_RPC_PROVIDER_ZKSYNC:-$RPC_URL}"
export JSON_RPC_PROVIDER_WORLDCHAIN="${JSON_RPC_PROVIDER_WORLDCHAIN:-$RPC_URL}"
export JSON_RPC_PROVIDER_UNICHAIN_SEPOLIA="${JSON_RPC_PROVIDER_UNICHAIN_SEPOLIA:-$RPC_URL}"
export JSON_RPC_PROVIDER_UNICHAIN="${JSON_RPC_PROVIDER_UNICHAIN:-$RPC_URL}"
export JSON_RPC_PROVIDER_MONAD_TESTNET="${JSON_RPC_PROVIDER_MONAD_TESTNET:-$RPC_URL}"
export JSON_RPC_PROVIDER_MONAD="${JSON_RPC_PROVIDER_MONAD:-$RPC_URL}"
export JSON_RPC_PROVIDER_SONEIUM="${JSON_RPC_PROVIDER_SONEIUM:-$RPC_URL}"
export JSON_RPC_PROVIDER_XLAYER="${JSON_RPC_PROVIDER_XLAYER:-$RPC_URL}"
export JSON_RPC_PROVIDER_LINEA="${JSON_RPC_PROVIDER_LINEA:-$RPC_URL}"
export JSON_RPC_PROVIDER_TEMPO="${JSON_RPC_PROVIDER_TEMPO:-$RPC_URL}"
export JSON_RPC_PROVIDER_SOLANA="${JSON_RPC_PROVIDER_SOLANA:-$RPC_URL}"

declare -a SHARDS=(
  "mainnet alpha - 0"
  "mainnet alpha - 1"
  "Mixed routes"
  "external class tests"
  "mainnet 0 2xx"
  "mainnet 1 2xx"
  "optimism-mainnet 0 2xx"
  "optimism-mainnet 1 2xx"
  "arbitrum-mainnet 0 2xx"
  "arbitrum-mainnet 1 2xx"
  "polygon-mainnet 0 2xx"
  "polygon-mainnet 1 2xx"
  "sepolia 0 2xx"
  "sepolia 1 2xx"
  "celo-mainnet 0 2xx"
  "celo-mainnet 1 2xx"
  "bnb-mainnet 0 2xx"
  "bnb-mainnet 1 2xx"
  "avalanche-mainnet 0 2xx"
  "avalanche-mainnet 1 2xx"
  "base-mainnet 0 2xx"
  "base-mainnet 1 2xx"
  "blast-mainnet 0 2xx"
  "blast-mainnet 1 2xx"
  "zora-mainnet 0 2xx"
  "zora-mainnet 1 2xx"
  "zksync-mainnet 0 2xx"
  "zksync-mainnet 1 2xx"
  "worldchain-mainnet 0 2xx"
  "worldchain-mainnet 1 2xx"
  "unichain-mainnet 0 2xx"
  "unichain-mainnet 1 2xx"
  "unichain-sepolia 0 2xx"
  "unichain-sepolia 1 2xx"
  "monad-mainnet 0 2xx"
  "monad-mainnet 1 2xx"
  "soneium-mainnet 0 2xx"
  "soneium-mainnet 1 2xx"
  "xlayer-mainnet 0 2xx"
  "xlayer-mainnet 1 2xx"
)

if [[ "$DRY_RUN" == "1" ]]; then
  SHARDS=("${SHARDS[@]:0:3}")
fi

rpc_healthcheck() {
  node -e "const http=require('http');const data=JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]});const u=new URL(process.argv[1]);const req=http.request({hostname:u.hostname,port:u.port||80,path:u.pathname||'/',method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(data)}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>{try{const j=JSON.parse(body);process.exit(j&&j.result?0:1)}catch{process.exit(1)}})});req.on('error',()=>process.exit(1));req.write(data);req.end();" "$RPC_URL"
}

detect_rpc_chain_id() {
  local chain_hex
  chain_hex="$(node -e "const http=require('http');const data=JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]});const u=new URL(process.argv[1]);const req=http.request({hostname:u.hostname,port:u.port||80,path:u.pathname||'/',method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(data)}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>{try{const j=JSON.parse(body);if(j&&j.result){process.stdout.write(String(j.result));process.exit(0)}process.exit(1)}catch{process.exit(1)}})});req.on('error',()=>process.exit(1));req.write(data);req.end();" "$RPC_URL" 2>/dev/null || true)"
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
    "mainnet alpha - 0"|"mainnet alpha - 1"|"Mixed routes"|"external class tests"|"mainnet 0 2xx"|"mainnet 1 2xx")
      echo "1"
      ;;
    "optimism-mainnet 0 2xx"|"optimism-mainnet 1 2xx")
      echo "10"
      ;;
    "arbitrum-mainnet 0 2xx"|"arbitrum-mainnet 1 2xx")
      echo "42161"
      ;;
    "polygon-mainnet 0 2xx"|"polygon-mainnet 1 2xx")
      echo "137"
      ;;
    "sepolia 0 2xx"|"sepolia 1 2xx")
      echo "11155111"
      ;;
    "celo-mainnet 0 2xx"|"celo-mainnet 1 2xx")
      echo "42220"
      ;;
    "bnb-mainnet 0 2xx"|"bnb-mainnet 1 2xx")
      echo "56"
      ;;
    "avalanche-mainnet 0 2xx"|"avalanche-mainnet 1 2xx")
      echo "43114"
      ;;
    "base-mainnet 0 2xx"|"base-mainnet 1 2xx")
      echo "8453"
      ;;
    "blast-mainnet 0 2xx"|"blast-mainnet 1 2xx")
      echo "81457"
      ;;
    "zora-mainnet 0 2xx"|"zora-mainnet 1 2xx")
      echo "7777777"
      ;;
    "zksync-mainnet 0 2xx"|"zksync-mainnet 1 2xx")
      echo "324"
      ;;
    "worldchain-mainnet 0 2xx"|"worldchain-mainnet 1 2xx")
      echo "480"
      ;;
    "unichain-mainnet 0 2xx"|"unichain-mainnet 1 2xx")
      echo "130"
      ;;
    "unichain-sepolia 0 2xx"|"unichain-sepolia 1 2xx")
      echo "1301"
      ;;
    "monad-mainnet 0 2xx"|"monad-mainnet 1 2xx")
      echo "10143"
      ;;
    "soneium-mainnet 0 2xx"|"soneium-mainnet 1 2xx")
      echo "1868"
      ;;
    "xlayer-mainnet 0 2xx"|"xlayer-mainnet 1 2xx")
      echo "196"
      ;;
    *)
      echo ""
      ;;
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
  if rpc_healthcheck; then
    return 0
  fi

  if [[ "$AUTO_HARDHAT" != "1" ]]; then
    echo "RPC not healthy at $RPC_URL and AUTO_HARDHAT=0; expecting externally managed RPC."
    return 1
  fi

  stop_hardhat_node_if_managed
  start_hardhat_node

  local i
  for ((i=1; i<=RPC_HEALTH_RETRIES; i++)); do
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
      if [[ "$SHARD_TIMEOUT_SEC" -gt 0 ]] && command -v timeout >/dev/null 2>&1; then
        timeout "$SHARD_TIMEOUT_SEC" yarn jest "$TEST_FILE" \
          --testRunner=jest-circus/runner \
          --runInBand \
          --testNamePattern="$shard" \
          >"$logfile" 2>&1
        exit_code=$?
      else
        yarn jest "$TEST_FILE" \
          --testRunner=jest-circus/runner \
          --runInBand \
          --testNamePattern="$shard" \
          >"$logfile" 2>&1
        exit_code=$?
      fi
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

pass_count="$(awk -F '\t' 'NR>1 && $2=="PASS"{c++} END{print c+0}' "$SUMMARY_TSV")"
fail_count="$(awk -F '\t' 'NR>1 && $2=="FAIL"{c++} END{print c+0}' "$SUMMARY_TSV")"
crash_count="$(awk -F '\t' 'NR>1 && $2=="CRASH"{c++} END{print c+0}' "$SUMMARY_TSV")"
skip_count="$(awk -F '\t' 'NR>1 && $2=="SKIPPED"{c++} END{print c+0}' "$SUMMARY_TSV")"
total_count="$(awk -F '\t' 'NR>1{c++} END{print c+0}' "$SUMMARY_TSV")"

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
  awk -F '\t' 'NR>1 { printf("| %s | %s | %s | %s | `%s` |\n", $1, $2, $3, $4, $5) }' "$SUMMARY_TSV"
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
