# 开发环境启动脚本 (Windows PowerShell)

Write-Host "🚀 启动开发环境..." -ForegroundColor Green
Write-Host "📁 使用 .env.development 配置文件" -ForegroundColor Yellow
Write-Host "🔧 启用热重载和调试模式" -ForegroundColor Yellow

# 停止现有服务
docker compose down

# 启动开发环境
docker compose --env-file .env.development up -d --build

Write-Host "✅ 开发环境启动完成！" -ForegroundColor Green
Write-Host "🌐 前端: http://localhost:3000" -ForegroundColor Cyan
Write-Host "🔗 后端API: http://localhost:4000" -ForegroundColor Cyan
Write-Host "📊 GraphQL: http://localhost:8000/graphql" -ForegroundColor Cyan
Write-Host "🗄️  数据库: localhost:5432" -ForegroundColor Cyan
Write-Host "🔴 Redis: localhost:6379" -ForegroundColor Cyan
Write-Host "📁 IPFS Gateway: http://localhost:8080" -ForegroundColor Cyan
Write-Host "⛓️  以太坊RPC: http://localhost:8545" -ForegroundColor Cyan

Write-Host ""
Write-Host "📝 查看日志: docker compose logs -f [service_name]" -ForegroundColor Gray
Write-Host "🛑 停止服务: docker compose down" -ForegroundColor Gray
