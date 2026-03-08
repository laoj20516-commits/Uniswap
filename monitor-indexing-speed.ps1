# Subgraph Indexing Speed Monitor
# Usage: .\monitor-indexing-speed.ps1 [interval_seconds]

param(
    [int]$Interval = 60
)

# Add Docker to PATH
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Subgraph Indexing Speed Monitor" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Monitoring every $Interval seconds. Press Ctrl+C to stop." -ForegroundColor Yellow
Write-Host ""

$startBlock = 24140000
$previousBlock = $null
$previousTime = $null
$initializationStartTime = $null

while ($true) {
    try {
        $currentTime = Get-Date

        # Get current block number
        $body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
        $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
            -Method POST `
            -ContentType "application/json" `
            -Body $body `
            -ErrorAction Stop

        if ($response.data -and $response.data._meta) {
            if ($response.data._meta.block -and $response.data._meta.block.number) {
                # Indexing has started
                if ($null -eq $previousBlock) {
                    Write-Host "[$($currentTime.ToString('HH:mm:ss'))] " -NoNewline -ForegroundColor Green
                    Write-Host "✓ Indexing started!" -ForegroundColor Green
                    if ($null -ne $initializationStartTime) {
                        $initDuration = ($currentTime - $initializationStartTime).TotalMinutes
                        Write-Host "  Initialization took: $([math]::Round($initDuration, 1)) minutes" -ForegroundColor Cyan
                    }
                    Write-Host ""
                }

                $currentBlock = [int]$response.data._meta.block.number
                $hasErrors = $response.data._meta.hasIndexingErrors

                Write-Host "[$($currentTime.ToString('HH:mm:ss'))] " -NoNewline -ForegroundColor Cyan
                Write-Host "Block: $currentBlock " -NoNewline -ForegroundColor Green

                if ($hasErrors) {
                    Write-Host "[ERRORS DETECTED] " -NoNewline -ForegroundColor Red
                }

                # Calculate progress
                $totalBlocks = 24191079 - $startBlock
                $indexedBlocks = $currentBlock - $startBlock
                $remainingBlocks = $totalBlocks - $indexedBlocks

                if ($indexedBlocks -gt 0) {
                    $progress = [math]::Round(($indexedBlocks / $totalBlocks) * 100, 2)
                    Write-Host "Progress: $progress% " -NoNewline -ForegroundColor Cyan
                    Write-Host "($indexedBlocks / $totalBlocks blocks)" -ForegroundColor Gray

                    # Calculate speed
                    if ($null -ne $previousBlock -and $null -ne $previousTime) {
                        $blocksDelta = $currentBlock - $previousBlock
                        $timeDelta = ($currentTime - $previousTime).TotalSeconds

                        if ($timeDelta -gt 0 -and $blocksDelta -gt 0) {
                            $blocksPerSecond = [math]::Round($blocksDelta / $timeDelta, 2)
                            $blocksPerMinute = [math]::Round($blocksDelta / ($timeDelta / 60), 0)

                            Write-Host "  Speed: $blocksPerSecond blocks/sec ($blocksPerMinute blocks/min)" -ForegroundColor Yellow

                            # Estimate time remaining
                            if ($remainingBlocks -gt 0 -and $blocksPerSecond -gt 0) {
                                $secondsRemaining = [math]::Round($remainingBlocks / $blocksPerSecond, 0)
                                $hoursRemaining = [math]::Round($secondsRemaining / 3600, 1)
                                $minutesRemaining = [math]::Round(($secondsRemaining % 3600) / 60, 0)

                                Write-Host "  ETA: ~$hoursRemaining hours ($minutesRemaining minutes)" -ForegroundColor Cyan
                            }
                        } elseif ($blocksDelta -eq 0) {
                            Write-Host "  [WARN] No progress since last check" -ForegroundColor Yellow
                        }
                    }

                    $previousBlock = $currentBlock
                    $previousTime = $currentTime
                } else {
                    Write-Host "Starting at block $startBlock..." -ForegroundColor Yellow
                    $previousBlock = $currentBlock
                    $previousTime = $currentTime
                }
            } else {
                # Still initializing
                if ($null -eq $initializationStartTime) {
                    $initializationStartTime = $currentTime
                }

                $waitDuration = ($currentTime - $initializationStartTime).TotalMinutes
                Write-Host "[$($currentTime.ToString('HH:mm:ss'))] " -NoNewline -ForegroundColor Cyan
                Write-Host "Subgraph is initializing... " -NoNewline -ForegroundColor Yellow
                Write-Host "(waiting for $([math]::Round($waitDuration, 1)) minutes)" -ForegroundColor Gray

                # Show troubleshooting tips after 5 minutes
                if ($waitDuration -gt 5) {
                    Write-Host "  [TIP] If this persists, check:" -ForegroundColor Yellow
                    Write-Host "    - Graph-Node logs: docker logs --tail 50 my-uniswap-interface-main-graph-node-1" -ForegroundColor Cyan
                    Write-Host "    - Run diagnostics: .\diagnose-subgraph.ps1" -ForegroundColor Cyan
                }
            }
        } else {
            # Response structure is unexpected
            Write-Host "[$($currentTime.ToString('HH:mm:ss'))] " -NoNewline -ForegroundColor Cyan
            Write-Host "Subgraph is initializing..." -ForegroundColor Yellow
        }
    } catch {
        Write-Host "[$($currentTime.ToString('HH:mm:ss'))] " -NoNewline -ForegroundColor Cyan
        Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    }

    Write-Host ""
    Start-Sleep -Seconds $Interval
}

