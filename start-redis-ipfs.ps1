# Start Docker services for Uniswap dev
# Uses docker-compose.yml in project root.
#
# Usage:
#   .\start-redis-ipfs.ps1              # Redis + IPFS only (no graph-node/postgres/nginx)
#   .\start-redis-ipfs.ps1 -RedisOnly   # Start only Redis and wait until it is ready
#   .\start-redis-ipfs.ps1 -GraphNode   # Only what graph-node needs: postgres, ipfs, graph-node
#   .\start-redis-ipfs.ps1 -FullStack   # All services: redis, ipfs, postgres, graph-node, nginx, backend, subgraph-deployer
#   .\start-redis-ipfs.ps1 full         # same as -FullStack
#
# After Docker is up, run backend and frontend in separate terminals:
#   Backend:  cd backend; yarn dev
#   Frontend: yarn web start

param(
    [switch]$FullStack,
    [switch]$RedisOnly,
    [switch]$GraphNode,
    [Parameter(ValueFromRemainingArguments=$true)]
    [string[]]$Rest
)

# "full" or "all" as first arg => FullStack; "graph" => GraphNode
if ($Rest -and $Rest[0]) {
    if ($Rest[0] -eq "full" -or $Rest[0] -eq "all") { $FullStack = $true }
    elseif ($Rest[0] -eq "graph") { $GraphNode = $true }
}

$dockerPath = "C:\Program Files\Docker\Docker\resources\bin"
if ($env:PATH -notlike "*$dockerPath*") {
    $env:PATH += ";$dockerPath"
    Write-Host "Docker added to PATH" -ForegroundColor Green
}

# Check Docker is available
docker ps 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker is not running or not installed. Start Docker Desktop first." -ForegroundColor Red
    exit 1
}

Write-Host "Docker: $(docker --version)" -ForegroundColor Cyan
Write-Host ""

# Change to project root
$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptPath

# Uses .env.defaults (Redis, Nginx, backend env_file all point to this file)
if (-not (Test-Path ".env.defaults")) {
    Write-Host ".env.defaults not found. Create it at repo root (see backend/env.example for key names)." -ForegroundColor Red
    exit 1
}

if ($FullStack) {
    Write-Host "Starting full Docker stack (redis, ipfs, postgres, graph-node, nginx, backend, subgraph-deployer)..." -ForegroundColor Green
    Write-Host "Missing images will be pulled; if pull fails, see scripts/DOCKER-REGISTRY-MIRROR.md" -ForegroundColor Gray
    Write-Host ""
    docker compose up -d
} elseif ($GraphNode) {
    Write-Host "Starting Graph Node stack (postgres, ipfs, graph-node)..." -ForegroundColor Green
    Write-Host "Missing images will be pulled; if pull fails, see scripts/DOCKER-REGISTRY-MIRROR.md" -ForegroundColor Gray
    Write-Host ""
    docker compose up -d postgres ipfs graph-node
} elseif ($RedisOnly) {
    Write-Host "Starting Redis only..." -ForegroundColor Green
    docker compose up -d redis
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Waiting for Redis on localhost:6379..." -ForegroundColor Gray
        $maxAttempts = 30
        $attempt = 0
        while ($attempt -lt $maxAttempts) {
            try {
                $tcp = New-Object System.Net.Sockets.TcpClient("127.0.0.1", 6379)
                $tcp.Close()
                Write-Host "Redis is ready." -ForegroundColor Green
                break
            } catch {
                $attempt++
                if ($attempt -ge $maxAttempts) {
                    Write-Host "Timeout waiting for Redis after ${maxAttempts}s." -ForegroundColor Red
                    exit 1
                }
                Start-Sleep -Seconds 1
            }
        }
    }
} else {
    Write-Host "Starting Redis and IPFS only..." -ForegroundColor Green
    docker compose up -d redis ipfs
}

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    if ($FullStack) {
        Write-Host "Full Docker stack started." -ForegroundColor Green
        Write-Host "  Graph Node:  http://localhost:8000" -ForegroundColor Cyan
        Write-Host "  Postgres:    localhost:5432" -ForegroundColor Cyan
        Write-Host "  Redis:       localhost:6379" -ForegroundColor Cyan
        Write-Host "  IPFS:        API localhost:5001, Gateway localhost:8080" -ForegroundColor Cyan
        Write-Host "  Nginx:       http://localhost:80" -ForegroundColor Cyan
        Write-Host "  Backend:     http://localhost:4000 (container)" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Run backend locally (dev/hot reload):  cd backend; yarn dev" -ForegroundColor Yellow
        Write-Host "Run frontend:  yarn web start" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "Status:  docker compose ps" -ForegroundColor Gray
        Write-Host "Stop:    docker compose down" -ForegroundColor Gray
        Write-Host ""
        docker compose ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}" 2>&1 | Out-Host
    } elseif ($GraphNode) {
        Write-Host "Graph Node stack started." -ForegroundColor Green
        Write-Host "  Graph Node:  http://localhost:8000" -ForegroundColor Cyan
        Write-Host "  Postgres:    localhost:5432" -ForegroundColor Cyan
        Write-Host "  IPFS:        API localhost:5001, Gateway localhost:8080" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Deploy subgraphs to this node (e.g. from packages/uniswap-v3-subgraph):  graph deploy --node http://localhost:8000/ ..." -ForegroundColor Yellow
        Write-Host ""
        Write-Host "Status:  docker compose ps postgres ipfs graph-node" -ForegroundColor Gray
        Write-Host "Logs:    docker compose logs -f graph-node" -ForegroundColor Gray
        Write-Host "Stop:    docker compose stop postgres ipfs graph-node" -ForegroundColor Gray
        Write-Host ""
        docker compose ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}" postgres ipfs graph-node 2>&1 | Out-Host
    } elseif ($RedisOnly) {
        Write-Host "Redis started and ready.  localhost:6379" -ForegroundColor Green
        Write-Host ""
        Write-Host "Status:  docker compose ps redis" -ForegroundColor Gray
        Write-Host "Stop:    docker compose stop redis" -ForegroundColor Gray
        Write-Host ""
        docker compose ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}" redis 2>&1 | Out-Host
    } else {
        Write-Host "Redis and IPFS started." -ForegroundColor Green
        Write-Host "  Redis:  localhost:6379" -ForegroundColor Cyan
        Write-Host "  IPFS:   API localhost:5001, Gateway localhost:8080" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "To have the backend use local IPFS for ipfs:// content (e.g. token logos):" -ForegroundColor Yellow
        Write-Host "  In .env.defaults set:  IPFS_GATEWAY_URL=http://localhost:8080" -ForegroundColor Cyan
        Write-Host "  Then restart the backend:  cd backend; yarn dev" -ForegroundColor Gray
        Write-Host ""
        Write-Host "Graph Node only:  .\start-redis-ipfs.ps1 -GraphNode" -ForegroundColor DarkCyan
        Write-Host "Full stack (all services):  .\start-redis-ipfs.ps1 -FullStack" -ForegroundColor DarkCyan
        Write-Host ""
        Write-Host "Status:  docker compose ps redis ipfs" -ForegroundColor Gray
        Write-Host "Logs:    docker compose logs -f redis  or  docker compose logs -f ipfs" -ForegroundColor Gray
        Write-Host "Stop:    docker compose stop redis ipfs" -ForegroundColor Gray
        Write-Host ""
        Write-Host "If you run the backend locally and need i.seadn.io (e.g. download:landing-seadn), set proxy: " -NoNewline -ForegroundColor Gray
        Write-Host "`$env:HTTPS_PROXY = 'http://127.0.0.1:1080'" -ForegroundColor DarkGray
        Write-Host ""
        docker compose ps --format "table {{.Name}}\t{{.Service}}\t{{.Status}}" redis ipfs 2>&1 | Out-Host
    }
} else {
    Write-Host ""
    Write-Host "Start failed. Check errors above." -ForegroundColor Red
    if ($FullStack) {
        Write-Host "If image pull failed (e.g. context deadline exceeded), configure a mirror: scripts/DOCKER-REGISTRY-MIRROR.md" -ForegroundColor Yellow
        docker compose logs --tail=20 2>$null
    } elseif ($GraphNode) {
        docker compose logs --tail=20 postgres ipfs graph-node 2>$null
    } else {
        docker compose logs --tail=20 redis ipfs 2>$null
    }
    exit 1
}
