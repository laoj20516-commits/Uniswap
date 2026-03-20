#!/bin/bash
# Deploy all subgraphs to local Graph Node (postgres + ipfs + graph-node).
# Prereq: Docker with graph-node + IPFS running (e.g. docker-compose up).
# 同步范围：部署前会执行 node scripts/apply-subgraph-sync-blocks.mjs，将 scripts/subgraph-sync-blocks.json 写入各子图。
# Usage: ./scripts/deploy-all-subgraphs-local.sh
#        ./scripts/deploy-all-subgraphs-local.sh --skip-v2
#        ./scripts/deploy-all-subgraphs-local.sh --skip-v4
#        ./scripts/deploy-all-subgraphs-local.sh --skip-volume
#        ./scripts/deploy-all-subgraphs-local.sh --skip-v2 --skip-v3 --skip-v4   # only Volume
#
# Env (optional): SKIP_V2=1 SKIP_V3=1 SKIP_V4=1 SKIP_VOLUME=1
#                 GRAPH_NODE_URL=http://localhost:8000 IPFS_URL=http://localhost:5001

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
GRAPH_NODE_URL="${GRAPH_NODE_URL:-http://localhost:8000}"
IPFS_URL="${IPFS_URL:-http://localhost:5001}"

# Parse optional flags
SKIP_V2="${SKIP_V2:-0}"
SKIP_V3="${SKIP_V3:-0}"
SKIP_V4="${SKIP_V4:-0}"
SKIP_VOLUME="${SKIP_VOLUME:-0}"
for arg in "$@"; do
  case "$arg" in
    --skip-v2)  SKIP_V2=1 ;;
    --skip-v3)  SKIP_V3=1 ;;
    --skip-v4)  SKIP_V4=1 ;;
    --skip-volume) SKIP_VOLUME=1 ;;
  esac
done

# Admin URL: same host, port 8020
ADMIN_URL="${GRAPH_NODE_URL%:*}:8020"
if [[ "$ADMIN_URL" == http* ]]; then
  : # already has scheme
else
  ADMIN_URL="http://$ADMIN_URL"
fi

# Graph binary: prefer repo node_modules
GRAPH_EXE="graph"
if [[ -x "$REPO_ROOT/node_modules/.bin/graph" ]]; then
  GRAPH_EXE="$REPO_ROOT/node_modules/.bin/graph"
fi

echo ""
echo "Graph Node (query): $GRAPH_NODE_URL"
echo "Graph Node (admin): $ADMIN_URL"
echo "IPFS:               $IPFS_URL"
echo ""

# ---------- 0. Apply unified sync block config ----------
echo "=== 0/5 Apply unified sync block config ==="
node "$REPO_ROOT/scripts/apply-subgraph-sync-blocks.mjs" || exit 1
echo "  [OK] subgraph-sync-blocks.json applied"
echo ""

run_graph() {
  "$GRAPH_EXE" "$@" 2>&1
}

# ---------- 1. V3 ----------
if [[ "$SKIP_V3" != "1" ]]; then
  echo "=== 1/5 Uniswap V3 subgraph ==="
  if ! command -v graph &>/dev/null && [[ ! -x "$REPO_ROOT/node_modules/.bin/graph" ]]; then
    echo "  [FAIL] Graph CLI not found. Install: npm install -g @graphprotocol/graph-cli"
    exit 1
  fi
  cd "$REPO_ROOT/packages/uniswap-v3-subgraph"
  if [[ -x "./deploy.sh" ]]; then
    ./deploy.sh
  else
    yarn codegen
    run_graph build
    run_graph create uniswap/uniswap-v3 --node "$ADMIN_URL" || true
    run_graph deploy --node "$ADMIN_URL" --ipfs "$IPFS_URL" --version-label v0.0.1 uniswap/uniswap-v3
  fi
  echo "  [OK] V3 deployed: $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v3"
  cd "$REPO_ROOT"
else
  echo "  [WARN] Skipping V3 (--skip-v3)"
fi

# ---------- 2. V2 ----------
if [[ "$SKIP_V2" != "1" ]]; then
  echo ""
  echo "=== 2/5 Uniswap V2 subgraph ==="
  cd "$REPO_ROOT/packages/uniswap-v2-subgraph"
  yarn build
  run_graph codegen v2-subgraph.yaml
  run_graph build v2-subgraph.yaml
  run_graph create uniswap/uniswap-v2 --node "$ADMIN_URL" || true
  run_graph deploy --node "$ADMIN_URL" --ipfs "$IPFS_URL" --version-label v0.0.1 uniswap/uniswap-v2 v2-subgraph.yaml
  echo "  [OK] V2 deployed: $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v2"
  cd "$REPO_ROOT"
else
  echo "  [WARN] Skipping V2 (--skip-v2)"
fi

# ---------- 3. V4 ----------
if [[ "$SKIP_V4" != "1" ]]; then
  echo ""
  echo "=== 3/5 Uniswap V4 subgraph (network: base) ==="
  cd "$REPO_ROOT/packages/uniswap-v4-subgraph"
  yarn codegen
  run_graph build
  run_graph create uniswap/uniswap-v4 --node "$ADMIN_URL" || true
  run_graph deploy --node "$ADMIN_URL" --ipfs "$IPFS_URL" --version-label v0.0.1 uniswap/uniswap-v4 subgraph.yaml
  echo "  [OK] V4 deployed: $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v4"
  cd "$REPO_ROOT"
else
  echo "  [WARN] Skipping V4 (--skip-v4)"
fi

# ---------- 4. Volume ----------
if [[ "$SKIP_VOLUME" != "1" ]]; then
  echo ""
  echo "=== 4/5 Volume subgraph (volume/volume-mainnet) ==="
  VOL_SUB="$REPO_ROOT/packages/volume-subgraphs"
  VOL_VOLUME="$VOL_SUB/subgraphs/volume"
  cd "$VOL_SUB"
  yarn exec mustache config/mainnet.json subgraphs/volume/subgraph.template.yaml > subgraphs/volume/subgraph.yaml
  yarn exec mustache config/mainnet.json subgraphs/volume/src/mapping.template.ts > subgraphs/volume/src/mapping.ts
  yarn exec mustache config/mainnet.json subgraphs/volume/src/services/rebase/rebase.template.ts > subgraphs/volume/src/services/rebase/rebase.ts
  cd "$VOL_VOLUME"
  run_graph codegen
  run_graph build
  run_graph create volume/volume-mainnet --node "$ADMIN_URL" || true
  run_graph deploy --node "$ADMIN_URL" --ipfs "$IPFS_URL" --version-label v0.0.1 volume/volume-mainnet subgraph.yaml
  echo "  [OK] Volume deployed: $GRAPH_NODE_URL/subgraphs/name/volume/volume-mainnet"
  cd "$REPO_ROOT"

  echo ""
  echo "=== 5/5 crvUSD subgraph (volume/crvusd-mainnet) ==="
  VOL_CRVUSD="$VOL_SUB/subgraphs/crvusd"
  cd "$VOL_CRVUSD"
  run_graph codegen
  run_graph build
  run_graph create volume/crvusd-mainnet --node "$ADMIN_URL" || true
  run_graph deploy --node "$ADMIN_URL" --ipfs "$IPFS_URL" --version-label v0.0.1 volume/crvusd-mainnet subgraph.yaml
  echo "  [OK] crvUSD deployed: $GRAPH_NODE_URL/subgraphs/name/volume/crvusd-mainnet"
  cd "$REPO_ROOT"
else
  echo "  [WARN] Skipping Volume (--skip-volume)"
fi

echo ""
echo "Done. Query endpoints:"
echo "  V3:    $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v3"
[[ "$SKIP_V2" != "1" ]]   && echo "  V2:    $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v2"
[[ "$SKIP_V4" != "1" ]]   && echo "  V4:    $GRAPH_NODE_URL/subgraphs/name/uniswap/uniswap-v4"
if [[ "$SKIP_VOLUME" != "1" ]]; then
  echo "  Volume: $GRAPH_NODE_URL/subgraphs/name/volume/volume-mainnet"
  echo "  crvUSD: $GRAPH_NODE_URL/subgraphs/name/volume/crvusd-mainnet"
fi
echo ""
