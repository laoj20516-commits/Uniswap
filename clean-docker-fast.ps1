# Fast Docker cleanup script (no user interaction)
Write-Host "Starting fast Docker cleanup..." -ForegroundColor Yellow

# Check if Docker daemon is running
$null = docker info 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker is not running. Start Docker Desktop and run this script again." -ForegroundColor Red
    exit 1
}

# Stop all services
Write-Host "Stopping all Docker services..." -ForegroundColor Cyan
docker compose down

# Clean Docker system and build cache
Write-Host "Cleaning Docker cache..." -ForegroundColor Cyan
docker system prune -f
docker builder prune -f

Write-Host "Fast Docker cleanup completed!" -ForegroundColor Green 