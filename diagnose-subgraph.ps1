# Subgraph Diagnosis Script
# Usage: .\diagnose-subgraph.ps1

# Add Docker to PATH
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Subgraph Diagnosis Tool" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check container status
Write-Host "=== 1. Container Status ===" -ForegroundColor Green
docker ps --format "table {{.Names}}\t{{.Status}}" | Select-String -Pattern "subgraph|graph-node|ipfs|postgres" | ForEach-Object {
    if ($_ -match "Up") {
        Write-Host "  [OK] $_" -ForegroundColor Green
    } else {
        Write-Host "  [ERROR] $_" -ForegroundColor Red
    }
}

# 2. Check subgraph deployer logs
Write-Host ""
Write-Host "=== 2. Subgraph Deployment Status ===" -ForegroundColor Green
$allDeployerLogs = docker logs my-uniswap-interface-main-subgraph-deployer-1 2>&1
$logLines = $allDeployerLogs | Measure-Object -Line
Write-Host "  Total log lines: $($logLines.Lines)" -ForegroundColor Gray

$deployerLogs = $allDeployerLogs | Select-String -Pattern "FINISHED|Created|deploy|error|ERROR|verifying|accessible|Subgraph|Graph-Node" | Select-Object -Last 10

if ($deployerLogs) {
    Write-Host "  Recent deployment activity:" -ForegroundColor Cyan
    foreach ($log in $deployerLogs) {
        if ($log -match "FINISHED|Created subgraph|Subgraph is accessible|Deployment verified") {
            Write-Host "    [OK] $log" -ForegroundColor Green
        } elseif ($log -match "error|ERROR|failed|Failed") {
            Write-Host "    [ERROR] $log" -ForegroundColor Red
        } elseif ($log -match "verifying|waiting|initializing") {
            Write-Host "    [INFO] $log" -ForegroundColor Yellow
        } else {
            Write-Host "    $log" -ForegroundColor Cyan
        }
    }

    # Check if deployment is still in progress
    $lastLog = $allDeployerLogs | Select-Object -Last 5
    if ($lastLog -match "waiting|Waiting|initializing|Initializing|Graph-Node") {
        Write-Host "  [INFO] Deployment appears to be in progress..." -ForegroundColor Yellow
        Write-Host "    View full logs: docker logs -f my-uniswap-interface-main-subgraph-deployer-1" -ForegroundColor Cyan
    }
} else {
    Write-Host "  [WARN] No deployment logs found" -ForegroundColor Yellow
    Write-Host "    View full logs: docker logs my-uniswap-interface-main-subgraph-deployer-1" -ForegroundColor Cyan
}

# 3. Check Graph-Node sync status
Write-Host ""
Write-Host "=== 3. Graph-Node Sync Status ===" -ForegroundColor Green
$graphLogs = docker logs --tail 10 my-uniswap-interface-main-graph-node-1 2>&1 | Select-String -Pattern "Syncing|latest_block_head|current_block_head" | Select-Object -Last 3

if ($graphLogs) {
    foreach ($log in $graphLogs) {
        if ($log -match "latest_block_head: (\d+)") {
            $latestBlock = $matches[1]
            Write-Host "  Latest block: $latestBlock" -ForegroundColor Cyan
        }
        if ($log -match "current_block_head: (\d+)") {
            $currentBlock = $matches[1]
            Write-Host "  Current block: $currentBlock" -ForegroundColor Cyan
        }
    }
} else {
    Write-Host "  [WARN] No sync logs found" -ForegroundColor Yellow
}

# 4. Check if subgraph is registered
Write-Host ""
Write-Host "=== 4. Subgraph Registration ===" -ForegroundColor Green
try {
    $body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    if ($response -and $response.data) {
        Write-Host "  [OK] Subgraph is registered and accessible" -ForegroundColor Green

        if ($response.data._meta -and $response.data._meta.block -and $response.data._meta.block.number) {
            Write-Host "  Block Number: $($response.data._meta.block.number)" -ForegroundColor Cyan
            Write-Host "  Has Errors: $($response.data._meta.hasIndexingErrors)" -ForegroundColor $(if ($response.data._meta.hasIndexingErrors) { "Red" } else { "Green" })

            $currentBlock = [int]$response.data._meta.block.number
            $startBlock = 24140000
            $indexedBlocks = $currentBlock - $startBlock

            if ($indexedBlocks -gt 0) {
                Write-Host "  [OK] Subgraph has started indexing ($indexedBlocks blocks indexed)" -ForegroundColor Green
            } else {
                Write-Host "  [WARN] Subgraph is registered but hasn't started indexing yet" -ForegroundColor Yellow
            }
        } else {
            Write-Host "  [WARN] Subgraph is registered but no blocks indexed yet" -ForegroundColor Yellow
            Write-Host "  This is normal for a newly deployed subgraph" -ForegroundColor Gray
            Write-Host "  Response structure: $($response | ConvertTo-Json -Depth 2 -Compress)" -ForegroundColor Gray
        }
    } else {
        Write-Host "  [ERROR] Subgraph returned empty or invalid response" -ForegroundColor Red
        Write-Host "  Response: $($response | ConvertTo-Json -Depth 2)" -ForegroundColor Gray
    }
} catch {
    Write-Host "  [ERROR] Cannot query subgraph: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "  This may mean the subgraph is not yet deployed or Graph-Node hasn't picked it up" -ForegroundColor Yellow
}

# 5. Check Graph-Node for subgraph assignment
Write-Host ""
Write-Host "=== 5. Graph-Node Subgraph Assignment ===" -ForegroundColor Green
$assignmentLogs = docker logs my-uniswap-interface-main-graph-node-1 2>&1 | Select-String -Pattern "Started all assigned|uniswap/uniswap-v3|Assigning subgraph" | Select-Object -Last 5

if ($assignmentLogs) {
    foreach ($log in $assignmentLogs) {
        if ($log -match "Started all assigned") {
            Write-Host "  $log" -ForegroundColor Cyan
        } elseif ($log -match "uniswap/uniswap-v3") {
            Write-Host "  [OK] Found subgraph reference: $log" -ForegroundColor Green
        } else {
            Write-Host "  $log" -ForegroundColor Cyan
        }
    }
} else {
    Write-Host "  [WARN] No subgraph assignment logs found" -ForegroundColor Yellow
    Write-Host "  Graph-Node may need to be restarted to pick up the subgraph" -ForegroundColor Yellow
}

# 6. Recommendations
Write-Host ""
Write-Host "=== 6. Recommendations ===" -ForegroundColor Green

$body = '{"query":"{ _meta { block { number } } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop | Out-Null

    if (-not $response.data._meta.block.number) {
        Write-Host "  [ACTION] Subgraph is registered but not indexing. Try:" -ForegroundColor Yellow
        Write-Host "    1. Restart Graph-Node: docker restart my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
        Write-Host "    2. Wait 1-2 minutes and check again" -ForegroundColor Cyan
        Write-Host "    3. Check logs: docker logs -f my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
    } else {
        Write-Host "  [OK] Subgraph is working correctly" -ForegroundColor Green
        Write-Host "    Monitor progress: .\monitor-indexing-speed.ps1" -ForegroundColor Cyan
    }
} catch {
    Write-Host "  [ACTION] Subgraph is not accessible. Check:" -ForegroundColor Yellow
    Write-Host "    1. Graph-Node is running: docker ps | Select-String graph-node" -ForegroundColor Cyan
    Write-Host "    2. Subgraph was deployed: docker logs my-uniswap-interface-main-subgraph-deployer-1 | Select-String FINISHED" -ForegroundColor Cyan
    Write-Host "    3. Restart Graph-Node if needed" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Diagnosis completed!" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

