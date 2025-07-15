#!/bin/bash

echo "🚀 启动生产环境..."
echo "📁 使用 .env.production 配置文件"
echo "⚡ 启用生产优化和性能模式"

# 停止现有服务
docker compose down

# 启动生产环境
docker compose --env-file .env.production up -d --build

echo "✅ 生产环境启动完成！"
echo "🌐 应用入口: http://localhost"
echo "📊 GraphQL: http://localhost/graphql"
echo "🔗 后端API: http://localhost/api"

echo ""
echo "📝 查看日志: docker compose logs -f [service_name]"
echo "🛑 停止服务: docker compose down"