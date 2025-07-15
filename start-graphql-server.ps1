# GraphQL 服务器启动脚本 (Windows PowerShell)

Write-Host "🚀 启动 GraphQL 服务器..." -ForegroundColor Green

# 检查环境变量
Write-Host "🔍 检查环境配置..." -ForegroundColor Yellow

$envFile = "server\.env"
if (Test-Path $envFile) {
    Write-Host "✅ 找到 .env 文件" -ForegroundColor Green
} else {
    Write-Host "⚠️  未找到 .env 文件，将使用默认配置" -ForegroundColor Yellow
}

# 检查 Docker 状态
Write-Host "🔍 检查 Docker 状态..." -ForegroundColor Yellow
try {
    docker info > $null 2>&1
    Write-Host "✅ Docker 正在运行" -ForegroundColor Green
} catch {
    Write-Host "❌ Docker 未运行，请先启动 Docker Desktop" -ForegroundColor Red
    Write-Host "💡 启动方法：在系统托盘中找到 Docker Desktop 图标并点击" -ForegroundColor Cyan
    exit 1
}

# 检查子图服务
Write-Host "🔍 检查子图服务..." -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local" -Method GET -TimeoutSec 5
    if ($response.StatusCode -eq 200) {
        Write-Host "✅ 子图服务正在运行" -ForegroundColor Green
    } else {
        Write-Host "⚠️  子图服务响应异常" -ForegroundColor Yellow
    }
} catch {
    Write-Host "❌ 子图服务未运行，正在启动..." -ForegroundColor Red
    
    # 启动 Docker 服务
    Write-Host "🚀 启动 Docker 服务..." -ForegroundColor Green
    try {
        & ".\start-docker.ps1"
        Write-Host "✅ Docker 服务启动完成" -ForegroundColor Green
        
        # 等待服务启动
        Write-Host "⏳ 等待子图服务启动..." -ForegroundColor Yellow
        Start-Sleep -Seconds 30
        
        # 再次检查
        $response = Invoke-WebRequest -Uri "http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local" -Method GET -TimeoutSec 10
        if ($response.StatusCode -eq 200) {
            Write-Host "✅ 子图服务启动成功" -ForegroundColor Green
        } else {
            Write-Host "❌ 子图服务启动失败" -ForegroundColor Red
            exit 1
        }
    } catch {
        Write-Host "❌ 启动 Docker 服务失败" -ForegroundColor Red
        exit 1
    }
}

# 检查 Node.js
Write-Host "🔍 检查 Node.js..." -ForegroundColor Yellow
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js 版本: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js 未安装" -ForegroundColor Red
    exit 1
}

# 进入 server 目录
Write-Host "📁 进入 server 目录..." -ForegroundColor Yellow
Set-Location "server"

# 检查依赖
Write-Host "🔍 检查依赖..." -ForegroundColor Yellow
if (Test-Path "node_modules") {
    Write-Host "✅ 依赖已安装" -ForegroundColor Green
} else {
    Write-Host "📦 安装依赖..." -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ 依赖安装失败" -ForegroundColor Red
        exit 1
    }
    Write-Host "✅ 依赖安装完成" -ForegroundColor Green
}

# 测试 GraphQL 连接
Write-Host "🧪 测试 GraphQL 连接..." -ForegroundColor Yellow
try {
    Set-Location ".."
    node test-graphql-connection.js
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ GraphQL 连接测试通过" -ForegroundColor Green
    } else {
        Write-Host "⚠️  GraphQL 连接测试失败，但继续启动服务器" -ForegroundColor Yellow
    }
} catch {
    Write-Host "⚠️  GraphQL 连接测试失败，但继续启动服务器" -ForegroundColor Yellow
}

# 启动服务器
Write-Host "🚀 启动服务器..." -ForegroundColor Green
Set-Location "server"

try {
    npm start
} catch {
    Write-Host "❌ 服务器启动失败" -ForegroundColor Red
    Write-Host "💡 可能的解决方案：" -ForegroundColor Cyan
    Write-Host "   1. 检查 .env 文件配置" -ForegroundColor White
    Write-Host "   2. 确保数据库连接正常" -ForegroundColor White
    Write-Host "   3. 检查端口是否被占用" -ForegroundColor White
    exit 1
} 