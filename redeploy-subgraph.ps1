# Subgraph Redeploy Script
# Usage: .\redeploy-subgraph.ps1

# Add Docker to PATH
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Subgraph Redeploy Tool" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check container status
Write-Host "=== 1. Checking container status ===" -ForegroundColor Green
$containerName = "my-uniswap-interface-main-subgraph-deployer-1"
$containerExists = docker ps -a --format "{{.Names}}" | Select-String -Pattern $containerName

if ($containerExists) {
    Write-Host "  Found container: $containerName" -ForegroundColor Cyan
    $isRunning = docker ps --format "{{.Names}}" | Select-String -Pattern $containerName
    if ($isRunning) {
        Write-Host "  Container is running, stopping..." -ForegroundColor Yellow
        docker stop $containerName
        Start-Sleep -Seconds 2
    }
    Write-Host "  Removing old container..." -ForegroundColor Yellow
    docker rm $containerName
} else {
    Write-Host "  Container does not exist, will create new one" -ForegroundColor Cyan
}

# 2. Rebuild and start
Write-Host ""
Write-Host "=== 2. Rebuilding and starting container ===" -ForegroundColor Green
Write-Host "  This may take a few minutes..." -ForegroundColor Yellow

try {
    docker-compose up -d --build subgraph-deployer
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  [OK] Container started successfully" -ForegroundColor Green
    } else {
        Write-Host "  [ERROR] Container start failed" -ForegroundColor Red
        exit 1
    }
} catch {
    Write-Host "  [ERROR] Error: $_" -ForegroundColor Red
    exit 1
}

# 3. Wait for container to start
Write-Host ""
Write-Host "=== 3. Waiting for container to start ===" -ForegroundColor Green
$maxWait = 30
$waited = 0
while ($waited -lt $maxWait) {
    $isRunning = docker ps --format "{{.Names}}" | Select-String -Pattern $containerName
    if ($isRunning) {
        Write-Host "  [OK] Container is running" -ForegroundColor Green
        break
    }
    Write-Host "  Waiting... ($waited/$maxWait seconds)" -ForegroundColor Yellow
    Start-Sleep -Seconds 2
    $waited += 2
}

if (-not $isRunning) {
    Write-Host "  [WARN] Container start timeout, please check manually" -ForegroundColor Yellow
}

# 4. Show logs
Write-Host ""
Write-Host "=== 4. Deployment logs (last 20 lines) ===" -ForegroundColor Green
Write-Host "  Tip: Press Ctrl+C to exit, or run 'docker logs -f $containerName' for real-time logs" -ForegroundColor Yellow
Write-Host ""
Start-Sleep -Seconds 3
docker logs --tail 20 $containerName

# 5. Verify deployment
Write-Host ""
Write-Host "=== 5. Verifying deployment ===" -ForegroundColor Green
Write-Host "  Waiting for Graph-Node and subgraph deployment to complete..." -ForegroundColor Yellow
Write-Host "  (This may take 30-60 seconds for initial setup)" -ForegroundColor Yellow

# First, wait for Graph-Node to be accessible
$graphNodeReady = $false
$maxWaitGraphNode = 60
$waitedGraphNode = 0
while ($waitedGraphNode -lt $maxWaitGraphNode) {
    try {
        $null = Invoke-WebRequest -Uri "http://localhost:8000/graphql?query=%7B__typename%7D" `
            -Method GET `
            -TimeoutSec 5 `
            -ErrorAction Stop
        $graphNodeReady = $true
        Write-Host "  [OK] Graph-Node is accessible" -ForegroundColor Green
        break
    } catch {
        Write-Host "  ⏳ Waiting for Graph-Node... ($waitedGraphNode/$maxWaitGraphNode seconds)" -ForegroundColor Yellow
        Start-Sleep -Seconds 5
        $waitedGraphNode += 5
    }
}

if (-not $graphNodeReady) {
    Write-Host "  [WARN] Graph-Node may not be ready yet, but continuing to check subgraph..." -ForegroundColor Yellow
}

# Now check if subgraph is deployed and accessible
Start-Sleep -Seconds 10
$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
$subgraphReady = $false
$maxRetries = 8
$retryCount = 0

while ($retryCount -lt $maxRetries -and -not $subgraphReady) {
    try {
        $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
            -Method POST `
            -ContentType "application/json" `
            -Body $body `
            -ErrorAction Stop

        if ($response.data -and $response.data._meta) {
            if ($response.data._meta.block) {
                Write-Host "  [OK] Subgraph is deployed and available" -ForegroundColor Green
                Write-Host "  Latest block: $($response.data._meta.block.number)" -ForegroundColor Cyan
                Write-Host "  Has indexing errors: $($response.data._meta.hasIndexingErrors)" -ForegroundColor $(if ($response.data._meta.hasIndexingErrors) { "Red" } else { "Green" })
                $subgraphReady = $true
            } else {
                Write-Host "  ⏳ Subgraph is accessible but still initializing... ($retryCount/$maxRetries)" -ForegroundColor Yellow
                Start-Sleep -Seconds 5
                $retryCount++
            }
        } else {
            Write-Host "  ⏳ Waiting for subgraph metadata... ($retryCount/$maxRetries)" -ForegroundColor Yellow
            Start-Sleep -Seconds 5
            $retryCount++
        }
    } catch {
        if ($retryCount -lt $maxRetries - 1) {
            Write-Host "  ⏳ Waiting for subgraph deployment... ($retryCount/$maxRetries)" -ForegroundColor Yellow
            Start-Sleep -Seconds 5
            $retryCount++
        } else {
            Write-Host "  [WARN] Cannot connect to subgraph yet (may still be deploying)" -ForegroundColor Yellow
            Write-Host "  Error: $($_.Exception.Message)" -ForegroundColor Red
            Write-Host "  This is normal if deployment just started. Please check logs:" -ForegroundColor Yellow
            Write-Host "    docker logs -f $containerName" -ForegroundColor Cyan
            Write-Host "  Or run later: .\query-subgraph.ps1" -ForegroundColor Yellow
        }
    }
}

# 6. Test priceUSD field (only if subgraph is ready)
if ($subgraphReady) {
    Write-Host ""
    Write-Host "=== 6. Testing priceUSD field ===" -ForegroundColor Green
    $body = '{"query":"query { tokens(first: 1, where: { totalValueLockedUSD_gt: \"0\" }) { id symbol priceUSD totalValueLockedUSD } }"}'
    try {
        $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
            -Method POST `
            -ContentType "application/json" `
            -Body $body `
            -ErrorAction Stop

        if ($response.data.tokens -and $response.data.tokens.Count -gt 0) {
            $token = $response.data.tokens[0]
            if ($token.priceUSD) {
                Write-Host "  [OK] priceUSD field exists" -ForegroundColor Green
                Write-Host "  Example: $($token.symbol) priceUSD = $($token.priceUSD)" -ForegroundColor Cyan
            } else {
                Write-Host "  [WARN] priceUSD field is null (may still be indexing)" -ForegroundColor Yellow
            }
        } else {
            Write-Host "  [WARN] No token data found (subgraph may still be indexing)" -ForegroundColor Yellow
        }
    } catch {
        Write-Host "  [WARN] Cannot query token data (subgraph may still be indexing)" -ForegroundColor Yellow
    }
} else {
    Write-Host ""
    Write-Host "=== 6. Testing priceUSD field ===" -ForegroundColor Green
    Write-Host "  [SKIP] Skipping priceUSD test - subgraph not ready yet" -ForegroundColor Yellow
    Write-Host "  Run .\query-subgraph.ps1 later to test priceUSD field" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Deployment completed!" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "  1. View real-time logs: docker logs -f $containerName" -ForegroundColor Cyan
Write-Host "  2. Check subgraph status: .\query-subgraph.ps1" -ForegroundColor Cyan
Write-Host "  3. View Graph-Node logs: docker logs --tail 50 my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
Write-Host ""
Write-Host "Note: Subgraph indexing may take several hours to a day, please be patient" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
