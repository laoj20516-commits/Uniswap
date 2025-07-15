# Production Environment Startup Script (Windows PowerShell)

Write-Host "Starting production environment..." -ForegroundColor Green
Write-Host "Using .env.production configuration file" -ForegroundColor Yellow
Write-Host "Enabling production optimization and performance mode" -ForegroundColor Yellow

# Stop existing services
docker compose down

# Start production environment
docker compose --env-file .env.production up -d --build

Write-Host "Production environment startup completed!" -ForegroundColor Green
Write-Host "Application entry: http://localhost" -ForegroundColor Cyan
Write-Host "GraphQL: http://localhost/graphql" -ForegroundColor Cyan
Write-Host "Backend API: http://localhost/api" -ForegroundColor Cyan

Write-Host ""
Write-Host "View logs: docker compose logs -f [service_name]" -ForegroundColor Gray
Write-Host "Stop services: docker compose down" -ForegroundColor Gray
