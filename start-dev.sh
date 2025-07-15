#!/bin/bash

echo "🚀 启动开发环境..."
echo "📁 使用 .env.development 配置文件"
echo "🔧 启用热重载和调试模式"

# 停止现有服务
docker compose down

# 启动开发环境
docker compose --env-file .env.development up -d --build

echo "✅ 开发环境启动完成！"
echo "🌐 前端: http://localhost:3000"
echo "🔗 后端API: http://localhost:4000"
echo "📊 GraphQL: http://localhost:8000/graphql"
echo "🗄️  数据库: localhost:5432"
echo "🔴 Redis: localhost:6379"
echo "📁 IPFS Gateway: http://localhost:8080"
echo "⛓️  以太坊RPC: http://localhost:8545"

echo ""
echo "📝 查看日志: docker compose logs -f [service_name]"
echo "🛑 停止服务: docker compose down"
