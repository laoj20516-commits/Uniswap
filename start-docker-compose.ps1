# Docker Compose startup script
# Automatically adds Docker to PATH and starts services

# Docker Desktop 安装程序路径（若未安装，可运行此 exe 进行安装）
$dockerDesktopInstaller = "C:\Users\Administrator\Downloads\Docker Desktop Installer (1).exe"
# 已安装的 Docker Desktop 可执行文件路径
$dockerDesktopExe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"

# Add Docker to PATH if not already present
$dockerPath = "C:\Program Files\Docker\Docker\resources\bin"
if ($env:PATH -notlike "*$dockerPath*") {
    $env:PATH += ";$dockerPath"
    Write-Host "Docker added to PATH" -ForegroundColor Green
}

# Check if Docker is available
try {
    $dockerVersion = docker --version 2>&1
    Write-Host "Docker: $dockerVersion" -ForegroundColor Cyan

    $composeVersion = docker compose version 2>&1
    Write-Host "Docker Compose: $composeVersion" -ForegroundColor Cyan
} catch {
    Write-Host "Docker is not installed or not running." -ForegroundColor Red
    if (Test-Path $dockerDesktopInstaller) {
        Write-Host "若尚未安装，请先运行安装程序：" -ForegroundColor Yellow
        Write-Host "  $dockerDesktopInstaller" -ForegroundColor Cyan
        Write-Host "安装完成后，从开始菜单启动 Docker Desktop，再重新运行本脚本。" -ForegroundColor Yellow
    } else {
        Write-Host "请先安装并启动 Docker Desktop，然后重新运行本脚本。" -ForegroundColor Yellow
    }
    exit 1
}

# Check if Docker Desktop is running
docker ps 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker Desktop is not running. Starting..." -ForegroundColor Yellow
    if (Test-Path $dockerDesktopExe) {
        Start-Process $dockerDesktopExe
        Write-Host "Waiting for Docker Desktop to start..." -ForegroundColor Yellow
        Start-Sleep -Seconds 10

        # Wait for Docker to be available
        $retries = 0
        while ($retries -lt 30) {
            try {
                docker ps 2>&1 | Out-Null
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "Docker Desktop is now running" -ForegroundColor Green
                    break
                }
            } catch {}
            $retries++
            Start-Sleep -Seconds 2
        }
    } else {
        Write-Host "Docker Desktop 未安装。若需安装，请运行：" -ForegroundColor Red
        Write-Host "  $dockerDesktopInstaller" -ForegroundColor Cyan
        exit 1
    }
}

# Change to project directory
$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptPath

# Start services
Write-Host ""
Write-Host "Starting Docker Compose services..." -ForegroundColor Green
docker compose up -d

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "Services started successfully!" -ForegroundColor Green
    Write-Host "  Redis: localhost:6379   IPFS Gateway: localhost:8080 (API: 5001)" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "If you run the server locally (e.g. yarn dev) and want IPFS content from this host:" -ForegroundColor Gray
    Write-Host "  Set IPFS_GATEWAY_URL=http://localhost:8080 in server/.env or .env" -ForegroundColor Gray
    Write-Host ""
    Write-Host "View service status: docker compose ps" -ForegroundColor Cyan
    Write-Host "View logs: docker compose logs -f" -ForegroundColor Cyan
    Write-Host "Stop services: docker compose down" -ForegroundColor Cyan

    Write-Host ""
    Write-Host "Current service status:" -ForegroundColor Yellow
    docker compose ps
} else {
    Write-Host ""
    Write-Host "Failed to start services. Please check logs." -ForegroundColor Red
    docker compose logs --tail=50
}
