# Docker cleanup script
Write-Host "Starting Docker cleanup..." -ForegroundColor Yellow

# Stop all services
Write-Host "Stopping all Docker services..." -ForegroundColor Cyan
docker compose down

# Clean Docker system
Write-Host "Cleaning Docker system cache..." -ForegroundColor Cyan
docker system prune -f

# Clean build cache
Write-Host "Cleaning build cache..." -ForegroundColor Cyan
docker builder prune -f

# Clean volumes (optional)
$cleanVolumes = Read-Host "Clean volumes? This will delete database data (y/N)"
if ($cleanVolumes -eq "y" -or $cleanVolumes -eq "Y") {
    Write-Host "Cleaning volumes..." -ForegroundColor Red
    docker volume prune -f
}

Write-Host "Docker cleanup completed!" -ForegroundColor Green
Write-Host "Now you can run .\start-dev.ps1" -ForegroundColor Green
