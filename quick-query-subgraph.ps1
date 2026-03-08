# Quick Subgraph Query Script
# Usage: .\quick-query-subgraph.ps1

# Add Docker to PATH
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
}

Write-Host ""
Write-Host "Quick Subgraph Query" -ForegroundColor Cyan
Write-Host "====================" -ForegroundColor Cyan
Write-Host ""

# Define the GraphQL query body
$body = @{
    query = "{ _meta { block { number } hasIndexingErrors } }"
} | ConvertTo-Json

try {
    Write-Host "Querying subgraph..." -ForegroundColor Yellow

    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body `
        -ErrorAction Stop

    Write-Host ""
    Write-Host "Results:" -ForegroundColor Green
    Write-Host "  Block Number: $($response.data._meta.block.number)" -ForegroundColor Cyan
    Write-Host "  Has Errors: $($response.data._meta.hasIndexingErrors)" -ForegroundColor $(if ($response.data._meta.hasIndexingErrors) { "Red" } else { "Green" })

    # Calculate progress if block number exists
    if ($response.data._meta.block.number) {
        $currentBlock = [int]$response.data._meta.block.number
        $startBlock = 24140000
        $latestBlock = 24191079
        $totalBlocks = $latestBlock - $startBlock
        $indexedBlocks = $currentBlock - $startBlock

        if ($indexedBlocks -gt 0) {
            $progress = [math]::Round(($indexedBlocks / $totalBlocks) * 100, 2)
            Write-Host ""
            Write-Host "Progress:" -ForegroundColor Green
            Write-Host "  Indexed: $indexedBlocks / $totalBlocks blocks" -ForegroundColor Cyan
            Write-Host "  Progress: $progress%" -ForegroundColor Cyan
            Write-Host "  Remaining: $($totalBlocks - $indexedBlocks) blocks" -ForegroundColor Yellow
        } else {
            Write-Host ""
            Write-Host "Status: Subgraph is just starting..." -ForegroundColor Yellow
        }
    } else {
        Write-Host ""
        Write-Host "Status: Subgraph is initializing (no blocks indexed yet)" -ForegroundColor Yellow
    }

} catch {
    Write-Host ""
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red

    if ($_.Exception.Message -like "*Body is required*") {
        Write-Host ""
        Write-Host "Hint: Make sure to define `$body variable first!" -ForegroundColor Yellow
        Write-Host "Example:" -ForegroundColor Cyan
        Write-Host "  `$body = @{ query = '{ _meta { block { number } } }' } | ConvertTo-Json" -ForegroundColor Gray
        Write-Host "  Invoke-RestMethod -Uri 'http://localhost:8000/...' -Method POST -ContentType 'application/json' -Body `$body" -ForegroundColor Gray
    }
}

Write-Host ""

