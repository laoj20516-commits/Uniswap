 # 生产环境部署脚本 (PowerShell)
param(
  [string]$Environment = "production"
)

Write-Host "🚀 开始部署 Uniswap 接口后端..." -ForegroundColor Green

# 1. 检查环境变量
if (-not (Test-Path ".env.$Environment")) {
  Write-Host "❌ 错误: .env.$Environment 文件不存在" -ForegroundColor Red
  Write-Host "💡 请复制 env.production.template 为 .env.$Environment 并配置实际值" -ForegroundColor Yellow
  exit 1
}

# 2. 安装依赖
Write-Host "📦 安装生产依赖..." -ForegroundColor Cyan
yarn install --production

# 3. 构建项目
Write-Host "🔨 构建项目..." -ForegroundColor Cyan
yarn build

# 4. 创建日志目录
Write-Host "📁 创建日志目录..." -ForegroundColor Cyan
if (-not (Test-Path "logs")) {
  New-Item -ItemType Directory -Path "logs"
}

# 5. 设置环境变量
$env:NODE_ENV = $Environment

# 6. 启动服务
Write-Host "🚀 启动 $Environment 服务..." -ForegroundColor Green
yarn start

Write-Host "✅ 部署完成！" -ForegroundColor Green