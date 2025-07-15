# Fast Docker cleanup script (no user interaction)
Write-Host "Starting fast Docker cleanup..." -ForegroundColor Yellow

# Stop all services
Write-Host "Stopping all Docker services..." -ForegroundColor Cyan
docker compose down

# Clean Docker system and build cache
Write-Host "Cleaning Docker cache..." -ForegroundColor Cyan
docker system prune -f
docker builder prune -f

Write-Host "Fast Docker cleanup completed!" -ForegroundColor Green 