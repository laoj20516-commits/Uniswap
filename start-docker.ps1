# Docker 服务启动脚本 (Windows PowerShell)

Write-Host "🔍 检查 Docker 状态..." -ForegroundColor Yellow

# 检查 Docker Desktop 是否运行
try {
    docker info > $null 2>&1
    Write-Host "✅ Docker Desktop 正在运行" -ForegroundColor Green
} catch {
    Write-Host "❌ Docker Desktop 未运行" -ForegroundColor Red
    Write-Host "请先启动 Docker Desktop，然后重新运行此脚本" -ForegroundColor Yellow
    Write-Host "启动方法：" -ForegroundColor Cyan
    Write-Host "1. 在系统托盘中找到 Docker Desktop 图标并点击" -ForegroundColor White
    Write-Host "2. 或从开始菜单启动 Docker Desktop" -ForegroundColor White
    Write-Host "3. 等待 Docker Desktop 完全启动（状态显示为 'Docker Desktop is running'）" -ForegroundColor White
    exit 1
}

Write-Host "🚀 启动开发环境..." -ForegroundColor Green
Write-Host "📁 使用 .env.development 配置文件" -ForegroundColor Yellow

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

Write-Host ""
Write-Host "📝 查看日志: docker compose logs -f [service_name]" -ForegroundColor Gray
Write-Host "🛑 停止服务: docker compose down" -ForegroundColor Gray
Write-Host ""
Write-Host "⏳ 等待服务启动后，可以运行: yarn run codegen" -ForegroundColor Yellow