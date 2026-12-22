#!/usr/bin/env bash
# Deploy V4RouterWithNative using env: POOL_MANAGER, WETH9, RPC_URL, PRIVATE_KEY
# Usage:
#   export POOL_MANAGER=0x... WETH9=0x... RPC_URL=... PRIVATE_KEY=...
#   ./script/deploy.sh
# Or with .env (copy .env.example to .env):
#   set -a; source .env; set +a; ./script/deploy.sh

set -e
cd "$(dirname "$0")/.."

if [ -z "$RPC_URL" ]; then
  echo "Error: RPC_URL is not set. Set it or source .env (see .env.example)." >&2
  exit 1
fi
if [ -z "$PRIVATE_KEY" ]; then
  echo "Error: PRIVATE_KEY is not set. Set it or source .env (see .env.example)." >&2
  exit 1
fi

# POOL_MANAGER and WETH9 optional if chain is supported (Base, Base Sepolia, Sepolia, Arbitrum One, Mainnet)
forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative \
  --broadcast \
  --rpc-url "$RPC_URL" \
  --private-key "$PRIVATE_KEY"

echo "Done. Check broadcast/ for transaction receipts."
