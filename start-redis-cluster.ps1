param(
    [switch]$Stop,
    [switch]$Status,
    [switch]$Recreate
)

# DEPRECATED:
# This PowerShell entrypoint is kept for backward compatibility only.
# Please use the unified Node script entrypoints instead:
#   yarn start:redis:cluster
#   yarn stop:redis:cluster
#   yarn status:redis:cluster
Write-Host "[DEPRECATED] start-redis-cluster.ps1 is deprecated. Please use: yarn start:redis:cluster" -ForegroundColor Yellow

$ErrorActionPreference = "Stop"
$dockerPath = "C:\Program Files\Docker\Docker\resources\bin"
if ($env:PATH -notlike "*$dockerPath*") {
    $env:PATH += ";$dockerPath"
}

docker ps 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker is not running. Start Docker Desktop first." -ForegroundColor Red
    exit 1
}

$nodes = 7000..7005
$network = "uniswap-redis-cluster-net"
$image = "redis:7-alpine"

function Remove-Cluster {
    foreach ($p in $nodes) {
        try {
            docker rm -f "redis-cluster-$p" | Out-Null
        } catch {
            # ignore missing container
        }
    }
    try {
        docker network rm $network | Out-Null
    } catch {
        # ignore missing network
    }
}

if ($Stop) {
    Remove-Cluster
    Write-Host "Redis cluster containers removed." -ForegroundColor Green
    exit 0
}

if ($Status) {
    docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | Select-String "redis-cluster"
    exit 0
}

if ($Recreate) {
    Remove-Cluster
}

$networkExists = docker network ls --format "{{.Name}}" | Select-String "^$network$" -Quiet
if (-not $networkExists) {
    docker network create $network | Out-Null
}

foreach ($p in $nodes) {
    try {
        docker rm -f "redis-cluster-$p" | Out-Null
    } catch {
        # ignore missing container
    }
    docker run -d `
      --name "redis-cluster-$p" `
      --net $network `
      -p "${p}:${p}" `
      $image `
      redis-server `
        --port $p `
        --cluster-enabled yes `
        --cluster-config-file nodes.conf `
        --cluster-node-timeout 5000 `
        --appendonly yes `
        --protected-mode no `
        --bind 0.0.0.0 | Out-Null
}

Start-Sleep -Seconds 4

$nodeArgs = @()
foreach ($p in $nodes) {
    $nodeArgs += "redis-cluster-${p}:${p}"
}

docker exec -i redis-cluster-7000 redis-cli --cluster create $nodeArgs --cluster-replicas 1 --cluster-yes | Out-Null

Write-Host ""
Write-Host "Redis Cluster started (3 masters + 3 replicas)." -ForegroundColor Green
Write-Host "Cluster nodes:" -ForegroundColor Cyan
foreach ($p in $nodes) {
    Write-Host "  - 127.0.0.1:$p"
}
Write-Host ""
Write-Host "Recommended .env.defaults:" -ForegroundColor Yellow
Write-Host "  REDIS_CACHE_ENABLED=true"
Write-Host "  REDIS_CLUSTER_ENABLED=true"
Write-Host "  REDIS_CLUSTER_NODES=127.0.0.1:7000,127.0.0.1:7001,127.0.0.1:7002,127.0.0.1:7003,127.0.0.1:7004,127.0.0.1:7005"
Write-Host ""
Write-Host "Verify cluster:" -ForegroundColor Gray
Write-Host "  docker exec -it redis-cluster-7000 redis-cli -p 7000 cluster nodes"
Write-Host ""
Write-Host "Stop cluster:" -ForegroundColor Gray
Write-Host "  yarn stop:redis:cluster"
