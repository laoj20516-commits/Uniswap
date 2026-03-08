#!/usr/bin/env bash
set -euo pipefail

echo "🚀 Uniswap subgraph deploy script"

#############################################
# 0. 读取环境变量 & .subgraph-env
#############################################
GRAPH_NODE_URL=${GRAPH_NODE_URL:-http://graph-node:8000}
IPFS_URL=${IPFS_URL:-http://ipfs:5001}

cd /app/subgraph
if [ -f .subgraph-env ]; then
  echo "📖 Loading .subgraph-env"
  source ./.subgraph-env
fi

SUBGRAPH_NAME=${V3_SUBGRAPH_NAME:-${SUBGRAPH_NAME:-uniswap/uniswap-v3}}

# 为 Graph CLI 暴露 IPFS 环境
export IPFS="$IPFS_URL"

echo "• GRAPH_NODE_URL = $GRAPH_NODE_URL"
echo "• IPFS_URL       = $IPFS_URL"
echo "• SUBGRAPH_NAME  = $SUBGRAPH_NAME"

#############################################
# 1. 等待依赖就绪
#############################################
wait_for() {
  local url=$1 msg=$2
  until curl -s "$url" >/dev/null; do
    echo "  ⏳ $msg"
    sleep 4
  done
  echo "  ✅ $msg Ready"
}

wait_for "$GRAPH_NODE_URL/graphql?query=%7B__typename%7D" "Graph-Node GraphQL"
wait_for "$IPFS_URL/api/v0/version"                     "IPFS"

#############################################
# 2. 生成代码 & build
#############################################
echo "🔧 graph codegen + build"
# 确保 NODE_PATH 包含 Graph CLI 的 node_modules，以便找到 Babel preset
export NODE_PATH="/graph-cli/node_modules:${NODE_PATH:-}"
yarn codegen
graph build

#############################################
# 3. 创建 & 部署
#############################################
echo "📝 graph create (幂等)"
graph create "$SUBGRAPH_NAME" --node "$GRAPH_NODE_URL" || true

echo "🚀 graph deploy"
# Use --version-label to avoid interactive prompt
# Note: --network parameter is read from subgraph.yaml, not needed here
# Workaround for Graph CLI playground error:
# The deploy command may fail with playground error after successful deployment
# We'll suppress the error and verify deployment actually succeeded

set +e  # Don't exit on error yet
DEPLOY_OUTPUT=$(graph deploy \
  --node "$GRAPH_NODE_URL" \
  --ipfs "$IPFS_URL" \
  --version-label "v0.0.1" \
  "$SUBGRAPH_NAME" 2>&1)
DEPLOY_EXIT_CODE=$?
set -e  # Re-enable exit on error

# Always show full output first
echo "$DEPLOY_OUTPUT"

# Check for playground error (known bug that doesn't affect deployment)
if echo "$DEPLOY_OUTPUT" | grep -q "Cannot read properties of undefined (reading 'playground')" || \
   echo "$DEPLOY_OUTPUT" | grep -q "TypeError.*playground"; then
  echo ""
  echo "⚠️  Warning: Graph CLI playground error detected (known bug, doesn't affect deployment)"
  echo "   Proceeding to verify actual deployment status..."
fi

# Extract the IPFS hash if present (indicates successful build)
IPFS_HASH=$(echo "$DEPLOY_OUTPUT" | grep -o "Build completed: Qm[a-zA-Z0-9]\{44\}" | cut -d' ' -f3 || echo "")
if [ -n "$IPFS_HASH" ]; then
  echo "   ✅ Build completed with IPFS hash: $IPFS_HASH"
fi

# Check for deployment success messages
if echo "$DEPLOY_OUTPUT" | grep -qi "deployed\|deployment"; then
  echo "   ✅ Deployment message found in output"
fi

# Check exit code
if [ $DEPLOY_EXIT_CODE -ne 0 ]; then
  echo "   ⚠️  Warning: graph deploy exited with code $DEPLOY_EXIT_CODE"
fi

# Always check if deployment actually succeeded, even if command reported error
echo ""
echo "🔍 Verifying deployment..."
sleep 10  # Give Graph-Node time to process the deployment

# Check if subgraph is actually available by querying it
MAX_RETRIES=6
RETRY_COUNT=0
DEPLOYED=false

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
  if curl -s -f "$GRAPH_NODE_URL/subgraphs/name/$SUBGRAPH_NAME?query=%7B__typename%7D" > /dev/null 2>&1; then
    echo "✅ Subgraph is accessible!"
    DEPLOYED=true
    break
  fi
  RETRY_COUNT=$((RETRY_COUNT + 1))
  echo "  ⏳ Waiting for deployment to become available... ($RETRY_COUNT/$MAX_RETRIES)"
  sleep 5
done

if [ "$DEPLOYED" = true ]; then
  echo ""
  echo "✅ Deployment verified successfully!"
  echo "   Subgraph is accessible at: $GRAPH_NODE_URL/subgraphs/name/$SUBGRAPH_NAME"

  # If there was a playground error but deployment succeeded, note it
  if echo "$DEPLOY_OUTPUT" | grep -q "playground"; then
    echo ""
    echo "ℹ️  Note: Graph CLI reported a playground error (known bug),"
    echo "   but deployment was successful. This error can be safely ignored."
  fi

  exit 0
else
  # Deployment verification failed
  echo ""
  echo "❌ Deployment verification failed"

  # Check if there was a playground error
  if echo "$DEPLOY_OUTPUT" | grep -q "playground"; then
    echo "   Error: Graph CLI playground error detected"
    echo "   However, deployment may still have succeeded."
    echo ""
    echo "   Troubleshooting steps:"
    echo "   1. Wait 30-60 seconds and manually check:"
    echo "      curl -s \"$GRAPH_NODE_URL/subgraphs/name/$SUBGRAPH_NAME?query=%7B__typename%7D\""
    echo ""
    echo "   2. Check Graph-Node logs for indexing status:"
    echo "      docker logs graph-node | tail -50"
    echo ""
    echo "   3. This is a known bug in Graph CLI 0.63.1"
    echo "      The playground error doesn't affect actual deployment"
  else
    echo "   Deployment failed with exit code: $DEPLOY_EXIT_CODE"
    echo "   Last 30 lines of output:"
    echo "$DEPLOY_OUTPUT" | tail -30
  fi

  exit 1
fi

echo -e "\n🎉 FINISHED — endpoint:"
echo "   $GRAPH_NODE_URL/subgraphs/name/$SUBGRAPH_NAME"

# 保持容器前台
tail -f /dev/null
