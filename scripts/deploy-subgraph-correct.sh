#!/bin/bash
set -e

echo "🚀 开始部署 Uniswap V3 子图（正确名称）..."

# 1. 等待 Graph Node GraphQL 就绪（8000 端口）
echo "⏳ 等待 Graph Node GraphQL（8000）..."
until curl -s "http://graph-node:8000/graphql?query={__typename}" >/dev/null; do
  echo "等待 Graph Node GraphQL 接口 (/graphql)..."
  sleep 5
done
echo "✅ Graph Node GraphQL 已就绪"

# 2. 等待 IPFS 就绪（5001 端口）
echo "⏳ 等待 IPFS（5001）..."
until curl -s http://ipfs:5001/api/v0/version >/dev/null; do
  echo "等待 IPFS..."
  sleep 5
done
echo "✅ IPFS 已就绪"

# 3. 进入子图目录
cd /app/subgraph

# 4. 环境变量（外部可覆盖）
export GRAPH_NODE_URL=${GRAPH_NODE_URL:-http://graph-node:8000}
export IPFS_URL=${IPFS_URL:-http://ipfs:5001}
export ETHEREUM_RPC=${ETHEREUM_RPC:-http://ethereum:8545}

echo "📦 安装依赖..."
yarn install --immutable

echo "🔧 codegen + build 子图..."
yarn codegen
graph build

echo "📝 创建子图（若不存在）..."
# 使用正确的子图名称：uniswap/uniswap-v3
graph create \
  --node $GRAPH_NODE_URL \
  uniswap/uniswap-v3 \
  || echo "子图已存在，跳过创建"

echo "🚀 部署子图..."
# 部署阶段再带 --ipfs
graph deploy \
  --node $GRAPH_NODE_URL \
  --ipfs $IPFS_URL \
  --network mainnet \
  uniswap/uniswap-v3

echo "✅ 子图部署完成！"
echo "GraphQL API: http://localhost:8000/subgraphs/name/uniswap/uniswap-v3"
echo "GraphiQL IDE: http://localhost:8001"

# 测试子图连接
echo "🔍 测试子图连接..."
curl -X POST http://localhost:8000/subgraphs/name/uniswap/uniswap-v3 \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}' \
  || echo "⚠️  子图连接测试失败，可能需要等待同步"

echo "🎉 部署完成！前端现在可以使用以下 URL 连接："
echo "   http://localhost:8000/subgraphs/name/uniswap/uniswap-v3"

# 保持容器运行
tail -f /dev/null 