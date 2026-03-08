# Fix Subgraph Discovery Issue
# This script helps resolve the issue where Graph-Node doesn't discover deployed subgraphs

# Add Docker to PATH
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Fix Subgraph Discovery" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check if subgraph endpoint is accessible
Write-Host "=== 1. Checking Subgraph Endpoint ===" -ForegroundColor Green
$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    if ($response.data) {
        Write-Host "  [OK] Subgraph endpoint is accessible" -ForegroundColor Green
        if ($response.data._meta.block.number) {
            Write-Host "  [OK] Subgraph is indexing! Block: $($response.data._meta.block.number)" -ForegroundColor Green
            exit 0
        } else {
            Write-Host "  [WARN] Subgraph is accessible but not indexing yet" -ForegroundColor Yellow
        }
    }
} catch {
    Write-Host "  [ERROR] Cannot access subgraph: $($_.Exception.Message)" -ForegroundColor Red
}

# 2. Check deployment logs
Write-Host ""
Write-Host "=== 2. Checking Deployment Status ===" -ForegroundColor Green
$deployLogs = docker logs my-uniswap-interface-main-subgraph-deployer-1 2>&1 | Select-String -Pattern "FINISHED|Created subgraph|Deployed|deploy" | Select-Object -Last 5

if ($deployLogs) {
    Write-Host "  Deployment logs:" -ForegroundColor Cyan
    foreach ($log in $deployLogs) {
        Write-Host "    $log" -ForegroundColor Gray
    }
} else {
    Write-Host "  [WARN] No deployment completion logs found" -ForegroundColor Yellow
}

# 3. Solution: Re-deploy subgraph while Graph-Node is running
Write-Host ""
Write-Host "=== 3. Solution: Re-deploy Subgraph ===" -ForegroundColor Green
Write-Host "  The issue is that Graph-Node only discovers subgraphs at startup." -ForegroundColor Yellow
Write-Host "  We need to re-deploy the subgraph while Graph-Node is running." -ForegroundColor Yellow
Write-Host ""

$redeploy = Read-Host "Re-deploy subgraph now? (Y/N)"

if ($redeploy -eq "Y" -or $redeploy -eq "y") {
    Write-Host ""
    Write-Host "  Re-deploying subgraph..." -ForegroundColor Yellow

    # Execute deploy command in subgraph-deployer container
    docker exec my-uniswap-interface-main-subgraph-deployer-1 sh -c "cd /app/subgraph && graph deploy --node http://graph-node:8000 --network mainnet uniswap/uniswap-v3" 2>&1 | ForEach-Object {
        if ($_ -match "Deployed|FINISHED|Created") {
            Write-Host "    [OK] $_" -ForegroundColor Green
        } elseif ($_ -match "error|ERROR|Error") {
            Write-Host "    [ERROR] $_" -ForegroundColor Red
        } else {
            Write-Host "    $_" -ForegroundColor Gray
        }
    }

    Write-Host ""
    Write-Host "  Waiting 10 seconds for Graph-Node to process..." -ForegroundColor Yellow
    Start-Sleep -Seconds 10

    # Check again
    Write-Host ""
    Write-Host "  Checking subgraph status..." -ForegroundColor Yellow
    $body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
    try {
        $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
            -Method POST `
            -ContentType "application/json" `
            -Body $body `
            -ErrorAction Stop

        if ($response.data._meta.block.number) {
            Write-Host "  [SUCCESS] Subgraph is now indexing! Block: $($response.data._meta.block.number)" -ForegroundColor Green
        } else {
            Write-Host "  [INFO] Subgraph is registered, indexing should start soon..." -ForegroundColor Yellow
            Write-Host "  Please wait a few minutes and check again with: .\quick-query-subgraph.ps1" -ForegroundColor Cyan
        }
    } catch {
        Write-Host "  [WARN] Still initializing: $($_.Exception.Message)" -ForegroundColor Yellow
    }
} else {
    Write-Host "  Skipped. You can manually re-deploy by running:" -ForegroundColor Yellow
    Write-Host "    docker exec my-uniswap-interface-main-subgraph-deployer-1 sh -c 'cd /app/subgraph && graph deploy --node http://graph-node:8000 --network mainnet uniswap/uniswap-v3'" -ForegroundColor Cyan
}

# 4. Alternative: Restart Graph-Node after deployment
Write-Host ""
Write-Host "=== 4. Alternative Solution ===" -ForegroundColor Green
Write-Host "  If re-deployment doesn't work, try:" -ForegroundColor Yellow
Write-Host "    1. Ensure subgraph is deployed (check subgraph-deployer logs)" -ForegroundColor Cyan
Write-Host "    2. Restart Graph-Node: docker restart my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
Write-Host "    3. Wait 1-2 minutes and check again" -ForegroundColor Cyan

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Fix completed!" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

