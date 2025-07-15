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
yarn codegen
graph build

#############################################
# 3. 创建 & 部署
#############################################
echo "📝 graph create (幂等)"
graph create "$SUBGRAPH_NAME" --node "$GRAPH_NODE_URL" || true

echo "🚀 graph deploy"
graph deploy \
  --node "$GRAPH_NODE_URL" \
  --network mainnet \
  "$SUBGRAPH_NAME"

echo -e "\n🎉 FINISHED — endpoint:"
echo "   $GRAPH_NODE_URL/subgraphs/name/$SUBGRAPH_NAME"

# 保持容器前台
tail -f /dev/null
