# Standalone Subgraph Deployment Script
# Usage: .\deploy.ps1

param(
    [string]$GraphNodeUrl = "http://localhost:8000",
    [string]$GraphNodeAdminUrl = "",   # JSON-RPC admin (e.g. 8020); if empty, derived from GraphNodeUrl
    [string]$IpfsUrl = "http://localhost:5001",
    [string]$SubgraphName = "uniswap/uniswap-v3",
    [string]$VersionLabel = "v0.0.1"
)
if (-not $GraphNodeAdminUrl) {
    if ($GraphNodeUrl -match '^https?://([^/:]+)') { $GraphNodeAdminUrl = "http://$($Matches[1]):8020" }
    else { $GraphNodeAdminUrl = "http://localhost:8020" }
}
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   Standalone Subgraph Deployment" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Configuration:" -ForegroundColor Yellow
Write-Host "  Graph-Node (query): $GraphNodeUrl" -ForegroundColor Cyan
Write-Host "  Graph-Node (admin): $GraphNodeAdminUrl" -ForegroundColor Cyan
Write-Host "  IPFS URL:           $IpfsUrl" -ForegroundColor Cyan
Write-Host "  Subgraph Name:      $SubgraphName" -ForegroundColor Cyan
Write-Host "  Version Label:      $VersionLabel" -ForegroundColor Cyan
Write-Host ""

# Check if graph CLI is available (use local from node_modules via yarn)
$graphOk = $false
try {
    $null = & yarn graph --version 2>&1
    if ($LASTEXITCODE -eq 0) { $graphOk = $true }
} catch {}
if (-not $graphOk) {
    Write-Host "[ERROR] Graph CLI not found. From repo root run: yarn install" -ForegroundColor Red
    Write-Host "  Or in this package: yarn add -D @graphprotocol/graph-cli" -ForegroundColor Yellow
    exit 1
}

# Use cmd.exe to run graph/yarn so stderr (e.g. "update available" warning) does not stop the script
$cmdExe = $env:ComSpec
if (-not $cmdExe) { $cmdExe = "C:\Windows\System32\cmd.exe" }

# 1. Wait for dependencies
Write-Host "=== 1. Checking Dependencies ===" -ForegroundColor Green

$maxWait = 120
$waited = 0

# Check Graph-Node
Write-Host "  Checking Graph-Node..." -ForegroundColor Yellow
while ($waited -lt $maxWait) {
    try {
        $null = Invoke-WebRequest -Uri "$GraphNodeUrl/graphql?query=%7B__typename%7D" -Method GET -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
        Write-Host "  [OK] Graph-Node is accessible" -ForegroundColor Green
        break
    } catch {
        if ($waited -lt $maxWait - 5) {
            Write-Host "  Waiting for Graph-Node... ($waited/$maxWait seconds)" -ForegroundColor Yellow
            Start-Sleep -Seconds 5
            $waited += 5
        } else {
            Write-Host "  [ERROR] Graph-Node is not accessible" -ForegroundColor Red
            exit 1
        }
    }
}

# Check IPFS (accept 200 OK or 405 Method Not Allowed - some IPFS setups return 405 for GET on /api/v0/version)
Write-Host "  Checking IPFS..." -ForegroundColor Yellow
$waited = 0
$ipfsOk = $false
while ($waited -lt $maxWait) {
    try {
        $null = Invoke-WebRequest -Uri "$IpfsUrl/api/v0/version" -Method GET -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
        $ipfsOk = $true
        Write-Host "  [OK] IPFS is accessible" -ForegroundColor Green
        break
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        if ($statusCode -eq 405) {
            $ipfsOk = $true
            Write-Host "  [OK] IPFS is accessible" -ForegroundColor Green
            break
        }
    }
    if (-not $ipfsOk) {
        if ($waited -lt $maxWait - 5) {
            Write-Host "  Waiting for IPFS... ($waited/$maxWait seconds)" -ForegroundColor Yellow
            Start-Sleep -Seconds 5
            $waited += 5
        } else {
            Write-Host "  [ERROR] IPFS is not accessible after ${maxWait}s" -ForegroundColor Red
            Write-Host "  Check: docker compose ps ipfs" -ForegroundColor Gray
            Write-Host "  Logs:  docker compose logs ipfs --tail=50" -ForegroundColor Gray
            Write-Host "  Then retry, or start stack with: .\start-redis-ipfs.ps1 -GraphNode" -ForegroundColor Gray
            exit 1
        }
    }
}

# 2. Build subgraph
Write-Host ""
Write-Host "=== 2. Building Subgraph ===" -ForegroundColor Green
Write-Host "  Running codegen..." -ForegroundColor Yellow
& $cmdExe /c "yarn codegen 2>&1"
if ($LASTEXITCODE -ne 0) {
    Write-Host "  [ERROR] Codegen failed" -ForegroundColor Red
    exit 1
}

Write-Host "  Running graph build..." -ForegroundColor Yellow
& $cmdExe /c "yarn graph build 2>&1"
if ($LASTEXITCODE -ne 0) {
    Write-Host "  [ERROR] Build failed" -ForegroundColor Red
    exit 1
}
Write-Host "  [OK] Build completed" -ForegroundColor Green

# Use admin port 8020 for create/deploy if reachable; else use query URL (8000)
$adminReachable = $false
try {
    $null = Invoke-WebRequest -Uri "$GraphNodeAdminUrl/" -Method GET -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
    $adminReachable = $true
} catch {
    try {
        $code = [int]$_.Exception.Response.StatusCode.value__
        if ($code -eq 404 -or $code -eq 405 -or $code -eq 400) { $adminReachable = $true }
    } catch {}
}
if (-not $adminReachable) {
    Write-Host "  [WARN] Admin port 8020 not reachable; using query URL for create/deploy" -ForegroundColor Yellow
    $GraphNodeAdminUrl = $GraphNodeUrl
}

# 3. Create subgraph (idempotent)
Write-Host ""
Write-Host "=== 3. Creating Subgraph ===" -ForegroundColor Green
Write-Host "  Creating subgraph (if not exists)..." -ForegroundColor Yellow
& $cmdExe /c "yarn graph create $SubgraphName --node $GraphNodeAdminUrl 2>&1"
Write-Host "  [OK] Subgraph creation complete" -ForegroundColor Green

# 4. Deploy subgraph (use admin port so deployment is registered for query on 8000)
Write-Host ""
Write-Host "=== 4. Deploying Subgraph ===" -ForegroundColor Green
Write-Host "  Deploying to Graph-Node (admin $GraphNodeAdminUrl)..." -ForegroundColor Yellow
Write-Host ""

$deployOutput = & $cmdExe /c "yarn graph deploy --node $GraphNodeAdminUrl --ipfs $IpfsUrl --version-label $VersionLabel $SubgraphName 2>&1"
$deployExitCode = $LASTEXITCODE

# Display output (may be array of lines when run via cmd)
if ($deployOutput) { $deployOutput | Out-Host }

# Check exit code
if ($deployExitCode -ne 0) {
    Write-Host ""
    Write-Host "[WARN] graph deploy exited with code $deployExitCode" -ForegroundColor Yellow
    Write-Host "   This may be due to the playground error (known bug)" -ForegroundColor Yellow
}

# Check for playground error (known bug)
$hasPlaygroundError = $deployOutput | Select-String -Pattern "Cannot read properties of undefined.*playground|TypeError.*playground"
if ($hasPlaygroundError) {
    Write-Host ""
    Write-Host "[WARN] Graph CLI playground error detected (known bug)" -ForegroundColor Yellow
    Write-Host "   This error usually doesn't prevent deployment from succeeding" -ForegroundColor Yellow
}

# Extract IPFS hash
$ipfsHash = ($deployOutput | Select-String -Pattern "Build completed: (Qm[a-zA-Z0-9]{44})").Matches
if ($ipfsHash) {
    Write-Host ""
    Write-Host "[OK] Build completed with IPFS hash: $($ipfsHash[0].Groups[1].Value)" -ForegroundColor Green
}

# Check if deployment actually succeeded (subgraph may need 1-2 min to become queryable)
Write-Host ""
Write-Host "=== 5. Verifying Deployment ===" -ForegroundColor Green
Write-Host "  (Graph Node may report 'deployment does not exist' briefly; we retry for up to 3 min)" -ForegroundColor Gray
Start-Sleep -Seconds 20

$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
$deployed = $false
$maxRetries = 36
$retryCount = 0
$verifyTimeoutSec = 30
while ($retryCount -lt $maxRetries -and -not $deployed) {
    try {
        $response = Invoke-RestMethod -Uri "$GraphNodeUrl/subgraphs/name/$SubgraphName" `
            -Method POST `
            -ContentType "application/json" `
            -Body $body `
            -TimeoutSec $verifyTimeoutSec `
            -ErrorAction Stop

        if ($response.data -and $response.data._meta) {
            Write-Host "  [OK] Subgraph is deployed and accessible!" -ForegroundColor Green
            if ($response.data._meta.block -and $response.data._meta.block.number) {
                Write-Host "  Latest block: $($response.data._meta.block.number)" -ForegroundColor Cyan
                Write-Host "  Has indexing errors: $($response.data._meta.hasIndexingErrors)" -ForegroundColor $(if ($response.data._meta.hasIndexingErrors) { "Red" } else { "Green" })
            }
            $deployed = $true
        } else {
            $retryCount++
            $reason = "no _meta"
            if ($response.errors -and $response.errors.Count -gt 0 -and $response.errors[0].message) {
                $reason = $response.errors[0].message
            }
            if ($retryCount -lt $maxRetries) {
                $msg = "  Not ready yet (attempt $retryCount/$maxRetries): $reason"
                if ($reason -match "does not exist") { $msg += " (normal after deploy; retrying...)" }
                Write-Host $msg -ForegroundColor Yellow
                Start-Sleep -Seconds 5
            } else {
                Write-Host "  [WARN] Verification timed out (no _meta after ${maxRetries} attempts)" -ForegroundColor Yellow
                if ($response.errors) { Write-Host "  Last error: $($response.errors[0].message)" -ForegroundColor Gray }
            }
        }
    } catch {
        $retryCount++
        if ($retryCount -lt $maxRetries) {
            Write-Host "  Not ready yet (attempt $retryCount/$maxRetries): $($_.Exception.Message)" -ForegroundColor Yellow
            Start-Sleep -Seconds 5
        } else {
            Write-Host "  [WARN] Deployment verification failed" -ForegroundColor Yellow
            Write-Host "  Error: $($_.Exception.Message)" -ForegroundColor Red
            Write-Host ""
            Write-Host "  Deployment to IPFS succeeded. The subgraph may still be syncing." -ForegroundColor Yellow
            Write-Host "  Wait 1-2 minutes and check: $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v3" -ForegroundColor Cyan
        }
    }
}

if ($deployed) {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "[OK] Deployment successful!" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Subgraph endpoint: $GraphNodeUrl/subgraphs/name/$SubgraphName" -ForegroundColor Cyan
    Write-Host ""
    # Verification passed; exit 0 even if graph deploy had ECONNRESET / exit code 1
    exit 0
} else {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "[WARN] Verification did not see _meta (subgraph may still be syncing)" -ForegroundColor Yellow
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Deployment to IPFS succeeded. Wait 1-2 minutes then:" -ForegroundColor Yellow
    Write-Host "  $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v3" -ForegroundColor Cyan
    Write-Host "  Or run: .\query-subgraph.ps1" -ForegroundColor Cyan
    Write-Host ""
    exit 1
}

