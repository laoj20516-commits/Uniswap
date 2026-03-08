# Check Deployment Logs Script
# Usage: .\check-deployment-logs.ps1

# Add Docker to PATH
$env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Deployment Logs Checker" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check if deployment container exists
Write-Host "=== 1. Container Status ===" -ForegroundColor Green
$containerName = "my-uniswap-interface-main-subgraph-deployer-1"
$containerStatus = docker ps -a --filter "name=$containerName" --format "{{.Status}}"

if ($containerStatus) {
    Write-Host "  Container: $containerName" -ForegroundColor Cyan
    Write-Host "  Status: $containerStatus" -ForegroundColor $(if ($containerStatus -match "Up") { "Green" } else { "Yellow" })
} else {
    Write-Host "  [ERROR] Container not found!" -ForegroundColor Red
    exit 1
}

# 2. Get full deployment logs
Write-Host ""
Write-Host "=== 2. Full Deployment Logs ===" -ForegroundColor Green
Write-Host "  Searching for 'graph deploy' output..." -ForegroundColor Yellow
Write-Host ""

$allLogs = docker logs $containerName 2>&1

# Find graph deploy section
$deployStart = -1
$lines = $allLogs -split "`n"
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match "graph deploy|🚀 graph deploy") {
        $deployStart = $i
        break
    }
}

if ($deployStart -ge 0) {
    Write-Host "  Found 'graph deploy' at line $($deployStart + 1)" -ForegroundColor Green
    Write-Host ""
    Write-Host "  --- Deployment Output (next 100 lines) ---" -ForegroundColor Cyan
    $maxLines = [Math]::Min($deployStart + 100, $lines.Count - 1)
    $outputLines = $lines[$deployStart..$maxLines]
    foreach ($line in $outputLines) {
        if ($null -eq $line) { continue }
        $lineStr = $line.ToString()
        if ($lineStr -match "error|ERROR|failed|Failed|Error") {
            Write-Host "  $lineStr" -ForegroundColor Red
        } elseif ($lineStr -match "Build completed|Deployment verified|Subgraph is accessible") {
            Write-Host "  $lineStr" -ForegroundColor Green
        } elseif ($lineStr -match "Warning|WARNING") {
            Write-Host "  $lineStr" -ForegroundColor Yellow
        } else {
            Write-Host "  $lineStr" -ForegroundColor Gray
        }
    }
} else {
    Write-Host "  [WARN] 'graph deploy' not found in logs" -ForegroundColor Yellow
    Write-Host "  Showing last 50 lines:" -ForegroundColor Cyan
    $allLogs | Select-Object -Last 50 | ForEach-Object {
        Write-Host "  $_" -ForegroundColor Gray
    }
}

# 3. Check for errors
Write-Host ""
Write-Host "=== 3. Error Summary ===" -ForegroundColor Green
$errors = $allLogs | Select-String -Pattern "error|ERROR|failed|Failed|Error" | Select-Object -Last 10
if ($errors) {
    Write-Host "  Found errors:" -ForegroundColor Red
    foreach ($err in $errors) {
        Write-Host "    $err" -ForegroundColor Red
    }
} else {
    Write-Host "  [OK] No obvious errors found" -ForegroundColor Green
}

# 4. Check if deployment reported success
Write-Host ""
Write-Host "=== 4. Deployment Verification ===" -ForegroundColor Green
$verificationLogs = $allLogs | Select-String -Pattern "Deployment verified|Subgraph is accessible|FINISHED" | Select-Object -Last 5
if ($verificationLogs) {
    Write-Host "  Deployment status messages:" -ForegroundColor Cyan
    foreach ($log in $verificationLogs) {
        if ($log -match "Deployment verified|Subgraph is accessible|FINISHED") {
            Write-Host "    [OK] $log" -ForegroundColor Green
        } else {
            Write-Host "    $log" -ForegroundColor Yellow
        }
    }
} else {
    Write-Host "  [WARN] No deployment verification messages found" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Check completed!" -ForegroundColor Cyan
Write-Host ""
Write-Host "To see full logs, run:" -ForegroundColor Yellow
Write-Host "  docker logs $containerName" -ForegroundColor Cyan
Write-Host ""

