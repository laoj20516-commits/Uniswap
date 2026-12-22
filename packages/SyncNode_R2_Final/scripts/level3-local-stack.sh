#!/usr/bin/env bash
# Level 3 Direct4337 local stack (run inside WSL Ubuntu): Anvil fork of Sepolia + Alto in safe mode.
#
#   L3_FORK_URL=<sepolia rpc> bash scripts/level3-local-stack.sh          # start both, Ctrl-C stops both
#   L3_BASELINE_ALTO=1 ...                                                 # also start unpatched Alto on :4338
#
# Pinned versions (see docs/LEVEL3_DIRECT4337_LOCAL.md for how they were checked):
#   Anvil  1.8.5  (Linux build; commit 51a52c59; ships the JS tracer Alto safe mode needs)
#   Alto   0.0.21 (@pimlico/alto, EntryPoint v0.7) WITH the SyncNode safe-mode v0.7 decoding patch
#          (tools/alto; install with `bash tools/alto/install-patched-alto.sh`). Results from this stack are
#          "local, patched Alto" evidence only and never replace the Sepolia hosted-bundler E2E.
#   Node   v22.13.1
#
# Blocks: `--block-time 1` mines one block per second. Alto waits for new blocks during startup and
# never becomes ready on an auto-mine-only Anvil whose head does not move without transactions.
#
# Finality: `--slots-in-an-epoch 1` makes Anvil's `finalized` tag trail `latest` by two blocks, so
# expiry release is exercised with a real finalized-block proof. Sepolia finalizes ~2 epochs (~13 min)
# behind head; this local setting is NOT representative of Sepolia timing.
#
# Hardfork: Anvil 1.8.5 defaults to Amsterdam, which Sepolia activated on 2026-10-06 (Glamsterdam).
#
# Keys: fresh random executor / utility keys per start, funded with anvil_setBalance and required to have
# no code. Anvil's public development keys are NOT usable on a Sepolia fork: all ten carry EIP-7702
# sweeper delegations on Sepolia, and a sweeper beneficiary makes Alto's filterOps revenue check underflow.
set -euo pipefail

: "${L3_FORK_URL:?Set L3_FORK_URL to a Sepolia RPC URL (it is not printed)}"
ANVIL_BIN="${ANVIL_BIN:-/opt/foundry-v1.8.5/anvil}"
NODE_BIN="${NODE_BIN:-/opt/node-v22.13.1/bin/node}"
ALTO_CLI="${ALTO_CLI:-/opt/alto-0.0.21-patched/node_modules/@pimlico/alto/esm/cli/alto.js}"
BASELINE_ALTO_CLI="${BASELINE_ALTO_CLI:-/opt/alto-0.0.21/node_modules/@pimlico/alto/esm/cli/alto.js}"
ANVIL_PORT="${ANVIL_PORT:-8545}"
ALTO_PORT="${ALTO_PORT:-4337}"
BASELINE_ALTO_PORT="${BASELINE_ALTO_PORT:-4338}"
LOG_DIR="${LOG_DIR:-/tmp/level3-local-stack}"
ENTRY_POINT_V07=0x0000000071727De22E5E9d8BAf0edAc6f37da032

ALTO_PKG="$(dirname "$(dirname "$(dirname "${ALTO_CLI}")")")"
VIEM_ACCOUNTS="$(dirname "$(dirname "${ALTO_PKG}")")/viem/_esm/accounts/index.js"
gen_key() { "${NODE_BIN}" -e "console.log('0x' + require('crypto').randomBytes(32).toString('hex'))"; }
address_of() {
  "${NODE_BIN}" --input-type=module -e \
    "const { privateKeyToAccount } = await import('${VIEM_ACCOUNTS}'); console.log(privateKeyToAccount(process.argv[1]).address)" "$1"
}
rpc() { curl -s -X POST -H 'content-type: application/json' --data "$1" "http://127.0.0.1:${ANVIL_PORT}"; }
fund_clean() { # key -> funds its address with 1000 ETH; refuses an address that carries code
  local address
  address="$(address_of "$1")"
  local code
  code="$(rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"eth_getCode\",\"params\":[\"${address}\",\"latest\"]}" | sed -E 's/.*"result":"(0x[0-9a-fA-F]*)".*/\1/')"
  [ "${code}" = "0x" ] || { echo "refusing bundler wallet ${address}: it has code ${code:0:48}" >&2; return 1; }
  rpc "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"anvil_setBalance\",\"params\":[\"${address}\",\"0x3635C9ADC5DEA00000\"]}" >/dev/null
  echo "${address}"
}
EXECUTOR_KEY="$(gen_key)"
UTILITY_KEY="$(gen_key)"
BASELINE_EXECUTOR_KEY="$(gen_key)"
"${ANVIL_BIN}" --version | head -1
"${NODE_BIN}" --version
"${NODE_BIN}" -e "console.log('alto', require('${ALTO_PKG}/package.json').version)"
if [ -f "${ALTO_PKG}/esm/rpc/validation/decodeTracedValidationResultV07.js" ]; then
  echo "alto build: PATCHED (SyncNode safe-mode v0.7 decoding patch)"
else
  echo "alto build: UNPATCHED - safe mode refuses every v0.7 user operation; run tools/alto/install-patched-alto.sh" >&2
  exit 1
fi
mkdir -p "${LOG_DIR}"

FORK_BLOCK="${FORK_BLOCK:-$(curl -s -X POST -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' "${L3_FORK_URL}" |
  sed -E 's/.*"result":"(0x[0-9a-fA-F]+)".*/\1/')}"
echo "fork block: $((FORK_BLOCK))"

# The fork URL (provider key) never goes on argv, where `ps` would show it: Anvil resolves the alias
# `l3fork` from a throwaway foundry.toml that reads L3_FORK_URL from the environment.
FORK_DIR="$(mktemp -d)"
printf '[profile.default]\n[rpc_endpoints]\nl3fork = "${L3_FORK_URL}"\n' >"${FORK_DIR}/foundry.toml"
(cd "${FORK_DIR}" && exec "${ANVIL_BIN}" --fork-url l3fork --fork-block-number "$((FORK_BLOCK))" --chain-id 11155111 \
  --host 0.0.0.0 --port "${ANVIL_PORT}" --block-time 1 --slots-in-an-epoch 1 --silent) &
ANVIL_PID=$!
trap 'kill ${BASELINE_PID:-} ${ALTO_PID:-} ${ANVIL_PID} 2>/dev/null || true; rm -rf "${FORK_DIR}"' EXIT INT TERM

for _ in $(seq 1 100); do
  curl -s -o /dev/null -X POST -H 'content-type: application/json' \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "http://127.0.0.1:${ANVIL_PORT}" && break
  sleep 0.3
done

start_alto() { # cli port log executor [utility]
  local cli="$1" port="$2" log="$3" executor="$4" utility="${5:-}"
  local extra_args=(--utility-private-key "${utility}" --deploy-simulations-contract true)
  if [ -z "${utility}" ]; then
    # Baseline: no utility wallet, so reuse the deterministic simulation contracts the first Alto deployed.
    local sim pim
    sim="$(sed -E 's/\x1b\[[0-9;]*m//g' "${LOG_DIR}/alto.log" | grep -aoE 'entrypointSimulationContractV7: "0x[0-9a-fA-F]{40}"' | head -1 | grep -oE '0x[0-9a-fA-F]{40}')"
    pim="$(sed -E 's/\x1b\[[0-9;]*m//g' "${LOG_DIR}/alto.log" | grep -aoE 'pimlicoSimulationContract: "0x[0-9a-fA-F]{40}"' | head -1 | grep -oE '0x[0-9a-fA-F]{40}')"
    [ -n "${sim}" ] && [ -n "${pim}" ] || { echo "simulation contract addresses not found in ${LOG_DIR}/alto.log" >&2; return 1; }
    extra_args=(--refilling-wallets false --deploy-simulations-contract false
      --entrypoint-simulation-contract-v7 "${sim}" --pimlico-simulation-contract "${pim}")
  fi
  "${NODE_BIN}" "${cli}" \
    --entrypoints "${ENTRY_POINT_V07}" \
    --rpc-url "http://127.0.0.1:${ANVIL_PORT}" \
    --port "${port}" \
    --executor-private-keys "${executor}" \
    "${extra_args[@]}" \
    --safe-mode true \
    --min-entity-stake 1 \
    --min-entity-unstake-delay 86400 \
    --block-time 1000 \
    --log-level info \
    >"${log}" 2>&1 &
}
wait_listening() { # port
  for _ in $(seq 1 120); do
    curl -s -o /dev/null -X POST -H 'content-type: application/json' \
      --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "http://127.0.0.1:$1" && return 0
    sleep 0.5
  done
  echo "bundler on :$1 did not start" >&2
  return 1
}

EXECUTOR_ADDRESS="$(fund_clean "${EXECUTOR_KEY}")" || exit 1
UTILITY_ADDRESS="$(fund_clean "${UTILITY_KEY}")" || exit 1
BASELINE_EXECUTOR_ADDRESS="$(fund_clean "${BASELINE_EXECUTOR_KEY}")" || exit 1
echo "bundler wallets (fresh, code-free, funded): executor ${EXECUTOR_ADDRESS}, utility ${UTILITY_ADDRESS}, baseline executor ${BASELINE_EXECUTOR_ADDRESS}"
start_alto "${ALTO_CLI}" "${ALTO_PORT}" "${LOG_DIR}/alto.log" "${EXECUTOR_KEY}" "${UTILITY_KEY}"
ALTO_PID=$!
wait_listening "${ALTO_PORT}"
echo "anvil pid ${ANVIL_PID} on :${ANVIL_PORT}; patched alto pid ${ALTO_PID} on :${ALTO_PORT}; log ${LOG_DIR}/alto.log"
if [ "${L3_BASELINE_ALTO:-0}" = "1" ]; then
  start_alto "${BASELINE_ALTO_CLI}" "${BASELINE_ALTO_PORT}" "${LOG_DIR}/alto-baseline.log" "${BASELINE_EXECUTOR_KEY}"
  BASELINE_PID=$!
  wait_listening "${BASELINE_ALTO_PORT}"
  echo "baseline (unpatched) alto pid ${BASELINE_PID} on :${BASELINE_ALTO_PORT}; log ${LOG_DIR}/alto-baseline.log"
fi
wait -n "${ANVIL_PID}" "${ALTO_PID}"
