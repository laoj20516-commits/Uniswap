# 企业级生产环境部署脚本 (Windows PowerShell)
param(
    [string]$DeployUser = "deploy",
    [string]$DeployHost = "your-server-ip",
    [string]$DeployPath = "C:\var\www\uniswap-backend",
    [string]$BackupPath = "C:\var\backups\uniswap-backend"
)

# 设置错误处理
$ErrorActionPreference = "Stop"

# 颜色定义
$Red = "Red"
$Green = "Green"
$Yellow = "Yellow"
$Blue = "Blue"

# 日志函数
function Write-LogInfo {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor $Blue
}

function Write-LogSuccess {
    param([string]$Message)
    Write-Host "[SUCCESS] $Message" -ForegroundColor $Green
}

function Write-LogWarning {
    param([string]$Message)
    Write-Host "[WARNING] $Message" -ForegroundColor $Yellow
}

function Write-LogError {
    param([string]$Message)
    Write-Host "[ERROR] $Message" -ForegroundColor $Red
}

# 配置变量
$AppName = "uniswap-backend"
$Pm2Config = "ecosystem.config.cjs"

Write-LogInfo "🚀 开始企业级部署 Uniswap 接口后端..."

# 1. 环境检查
Write-LogInfo "📋 检查部署环境..."

# 检查必要环境变量
$RequiredVars = @("DEPLOY_HOST", "DB_HOST", "DB_PASS", "SESSION_SECRET", "DOMAIN")
$MissingVars = @()

foreach ($var in $RequiredVars) {
    if (-not (Get-Variable -Name $var -ErrorAction SilentlyContinue) -or 
        [string]::IsNullOrEmpty((Get-Variable -Name $var -ErrorAction SilentlyContinue).Value)) {
        $MissingVars += $var
    }
}

if ($MissingVars.Count -gt 0) {
    Write-LogError "缺少必要环境变量: $($MissingVars -join ', ')"
    Write-LogInfo "请设置以下环境变量:"
    foreach ($var in $MissingVars) {
        Write-Host "  `$env:$var = 'your_value'"
    }
    exit 1
}

# 检查生产环境配置文件
if (-not (Test-Path ".env.production")) {
    Write-LogError ".env.production 文件不存在"
    Write-LogInfo "请复制 env.production.template 为 .env.production 并配置实际值"
    exit 1
}

Write-LogSuccess "环境检查通过"

# 2. 构建项目
Write-LogInfo "🔨 构建生产版本..."

# 清理旧的构建文件
if (Test-Path "dist") {
    Remove-Item -Path "dist" -Recurse -Force
    Write-LogInfo "清理旧的构建文件"
}

# 安装生产依赖
Write-LogInfo "📦 安装生产依赖..."
npm ci --only=production

# 构建项目
Write-LogInfo "🔨 构建项目..."
npm run build

# 验证构建结果
if (-not (Test-Path "dist\index.js")) {
    Write-LogError "构建失败: dist\index.js 不存在"
    exit 1
}

Write-LogSuccess "项目构建完成"

# 3. 创建必要的目录
Write-LogInfo "📁 创建必要的目录..."
$Directories = @("logs", "cache\pool-images", "cache\token-images", "cache\banner-images", "backups")

foreach ($dir in $Directories) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
}

Write-LogSuccess "目录创建完成"

# 4. 数据库迁移
Write-LogInfo "🗄️ 执行数据库迁移..."
if (Test-Path "dist\migration\runMigrations.js") {
    $env:NODE_ENV = "production"
    node dist\migration\runMigrations.js
    Write-LogSuccess "数据库迁移完成"
} else {
    Write-LogWarning "数据库迁移脚本不存在，跳过迁移"
}

# 5. 备份当前版本（如果存在）
try {
    $pm2Status = pm2 list 2>$null
    if ($pm2Status -match $AppName) {
        Write-LogInfo "💾 备份当前版本..."
        $BackupName = "backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        
        if (-not (Test-Path $BackupPath)) {
            New-Item -ItemType Directory -Path $BackupPath -Force | Out-Null
        }
        
        # 停止当前应用
        pm2 stop $AppName 2>$null
        
        # 备份当前文件
        if (Test-Path $DeployPath) {
            $BackupFile = Join-Path $BackupPath "$BackupName.zip"
            Compress-Archive -Path "$DeployPath\*" -DestinationPath $BackupFile -Force
            Write-LogSuccess "当前版本已备份到 $BackupFile"
        }
    }
} catch {
    Write-LogWarning "备份过程出现警告: $($_.Exception.Message)"
}

# 6. 部署新版本
Write-LogInfo "🚀 部署新版本..."

# 创建部署目录（如果不存在）
if (-not (Test-Path $DeployPath)) {
    New-Item -ItemType Directory -Path $DeployPath -Force | Out-Null
}

# 复制文件到部署目录
Copy-Item -Path "dist\*" -Destination $DeployPath -Recurse -Force
Copy-Item -Path "package.json" -Destination $DeployPath -Force

# 复制锁文件
if (Test-Path "yarn.lock") {
    Copy-Item -Path "yarn.lock" -Destination $DeployPath -Force
} elseif (Test-Path "package-lock.json") {
    Copy-Item -Path "package-lock.json" -Destination $DeployPath -Force
}

Copy-Item -Path ".env.production" -Destination "$DeployPath\.env" -Force
Copy-Item -Path $Pm2Config -Destination $DeployPath -Force

# 复制静态资源
if (Test-Path "public") {
    Copy-Item -Path "public" -Destination $DeployPath -Recurse -Force
}

Write-LogSuccess "文件部署完成"

# 7. 启动应用
Write-LogInfo "🚀 启动应用..."

Set-Location $DeployPath

# 安装生产依赖
Write-LogInfo "📦 安装生产依赖..."
npm ci --only=production

# 启动 PM2 应用
Write-LogInfo "🔄 启动 PM2 应用..."
pm2 start $Pm2Config --env production

# 保存 PM2 配置
pm2 save

Write-LogSuccess "应用启动完成"

# 8. 健康检查
Write-LogInfo "🏥 执行健康检查..."

# 等待应用启动
Start-Sleep -Seconds 10

# 检查应用状态
$pm2Status = pm2 list
if ($pm2Status -match "$AppName.*online") {
    Write-LogSuccess "应用状态: 在线"
} else {
    Write-LogError "应用启动失败"
    pm2 logs $AppName --lines 20
    exit 1
}

# 检查端口监听
$Port = (Get-Content ".env" | Where-Object { $_ -match "PORT=" } | ForEach-Object { $_.Split('=')[1] }) -replace '"', ''
if (-not $Port) { $Port = "4000" }

$Listening = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
if ($Listening) {
    Write-LogSuccess "端口 $Port 监听正常"
} else {
    Write-LogWarning "端口 $Port 未监听，请检查应用配置"
}

# 9. 清理
Write-LogInfo "🧹 清理临时文件..."
Set-Location $PWD
if (Test-Path "dist") {
    Remove-Item -Path "dist" -Recurse -Force
}

# 10. 部署完成
Write-LogSuccess "🎉 企业级部署完成！"
Write-LogInfo "应用信息:"
Write-Host "  - 应用名称: $AppName"
Write-Host "  - 部署路径: $DeployPath"
Write-Host "  - 端口: $Port"
Write-Host "  - PM2 状态: $((pm2 list | Select-String $AppName | ForEach-Object { $_.ToString().Split()[9] }))"

Write-LogInfo "📊 监控命令:"
Write-Host "  - 查看状态: pm2 status"
Write-Host "  - 查看日志: pm2 logs $AppName"
Write-Host "  - 监控面板: pm2 monit"
Write-Host "  - 重启应用: pm2 restart $AppName"

Write-LogSuccess "🚀 部署脚本执行完成！" 