# Subgraph Query Script
# Usage: .\query-subgraph.ps1

# Add Docker to PATH
$env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Subgraph Query Tool" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Health Check
Write-Host "=== 1. Subgraph Health Check ===" -ForegroundColor Green
$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    if ($response.data -and $response.data._meta) {
        if ($response.data._meta.block -and $response.data._meta.block.number) {
            Write-Host "[OK] Subgraph health check successful" -ForegroundColor Green
            Write-Host "Latest block number: $($response.data._meta.block.number)" -ForegroundColor Cyan
            $hasErrors = $response.data._meta.hasIndexingErrors
            $errorColor = if ($hasErrors) { "Red" } else { "Green" }
            Write-Host "Has indexing errors: $hasErrors" -ForegroundColor $errorColor

            # Show indexing progress if available
            $currentBlock = [int]$response.data._meta.block.number
            $startBlock = 24140000
            if ($currentBlock -gt $startBlock) {
                $indexedBlocks = $currentBlock - $startBlock
                Write-Host "Indexed blocks: $indexedBlocks (from block $startBlock)" -ForegroundColor Cyan
            }
        } else {
            Write-Host "[WARN] Subgraph is accessible but not yet indexing" -ForegroundColor Yellow
            Write-Host "Graph-Node may still be assigning the subgraph (usually takes 1-5 minutes)" -ForegroundColor Gray
            Write-Host ""
            Write-Host "Troubleshooting:" -ForegroundColor Yellow
            Write-Host "  1. Wait a few more minutes and check again" -ForegroundColor Cyan
            Write-Host "  2. Check Graph-Node logs: docker logs --tail 50 my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
            Write-Host "  3. Run diagnostics: .\diagnose-subgraph.ps1" -ForegroundColor Cyan
        }
    } else {
        Write-Host "[WARN] Subgraph response abnormal (may still be initializing)" -ForegroundColor Yellow
        Write-Host "Response structure: $($response | ConvertTo-Json -Depth 2)" -ForegroundColor Gray
    }
} catch {
    Write-Host "[ERROR] Subgraph health check failed" -ForegroundColor Red
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
}

# 2. Query Token List
Write-Host ""
Write-Host "=== 2. Query Token List (first 5) ===" -ForegroundColor Green
$body = '{"query":"query { tokens(first: 5) { id symbol name decimals } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    if ($response.data.tokens -and $response.data.tokens.Count -gt 0) {
        Write-Host "[OK] Found $($response.data.tokens.Count) tokens:" -ForegroundColor Green
        foreach ($token in $response.data.tokens) {
            Write-Host "  - $($token.symbol): $($token.id)" -ForegroundColor Cyan
        }
    } else {
        Write-Host "[WARN] No token data found yet" -ForegroundColor Yellow
        Write-Host "Subgraph may still be indexing, please wait..." -ForegroundColor Gray
    }
} catch {
    Write-Host "[ERROR] Query failed: $($_.Exception.Message)" -ForegroundColor Red
}

# 3. Query Factory
Write-Host ""
Write-Host "=== 3. Query Factory ===" -ForegroundColor Green
$body = '{"query":"{ factories { id poolCount } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    if ($response.data.factories -and $response.data.factories.Count -gt 0) {
        Write-Host "[OK] Found Factory:" -ForegroundColor Green
        Write-Host "  ID: $($response.data.factories[0].id)" -ForegroundColor Cyan
        Write-Host "  Pool count: $($response.data.factories[0].poolCount)" -ForegroundColor Cyan
    } else {
        Write-Host "[WARN] No Factory data found yet" -ForegroundColor Yellow
    }
} catch {
    Write-Host "[ERROR] Query failed: $($_.Exception.Message)" -ForegroundColor Red
}

# 4. Additional Info
Write-Host ""
Write-Host "=== 4. Additional Information ===" -ForegroundColor Green
Write-Host "Subgraph endpoint: http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -ForegroundColor Cyan
Write-Host ""
Write-Host "Useful commands:" -ForegroundColor Yellow
Write-Host "  - Monitor indexing: .\monitor-indexing-speed.ps1" -ForegroundColor Cyan
Write-Host "  - Diagnose issues: .\diagnose-subgraph.ps1" -ForegroundColor Cyan
Write-Host "  - View Graph-Node logs: docker logs -f my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
Write-Host ""

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Query completed!" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

