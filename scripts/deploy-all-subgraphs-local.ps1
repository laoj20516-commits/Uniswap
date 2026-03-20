# Deploy all subgraphs to local Graph Node (postgres + ipfs + graph-node).
# Prereq: .\start-redis-ipfs.ps1 -GraphNode
#         For V4 (base network): docker-compose.yml graph-node has base in ethereum env; restart graph-node after changing it.
# 同步范围：部署前会执行 node scripts/apply-subgraph-sync-blocks.mjs，将 scripts/subgraph-sync-blocks.json 写入各子图。
# Usage: .\scripts\deploy-all-subgraphs-local.ps1
#        .\scripts\deploy-all-subgraphs-local.ps1 -SkipV2
#        .\scripts\deploy-all-subgraphs-local.ps1 -SkipV4
#        .\scripts\deploy-all-subgraphs-local.ps1 -SkipVolume
#        .\scripts\deploy-all-subgraphs-local.ps1 -SkipV2 -SkipV3 -SkipV4   # only Volume

param(
    [switch]$SkipV2,
    [switch]$SkipV3,
    [switch]$SkipV4,
    [switch]$SkipVolume,
    [string]$GraphNodeUrl = "http://localhost:8000",
    [string]$IpfsUrl = "http://localhost:5001"
)

$ErrorActionPreference = "Stop"
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptRoot
$cmdExe = $env:ComSpec
if (-not $cmdExe) { $cmdExe = "C:\Windows\System32\cmd.exe" }

function Write-Step { param($Msg) Write-Host "`n=== $Msg ===" -ForegroundColor Cyan }
function Write-Ok    { param($Msg) Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn  { param($Msg) Write-Host "  [WARN] $Msg" -ForegroundColor Yellow }
function Write-Fail  { param($Msg) Write-Host "  [FAIL] $Msg" -ForegroundColor Red }

Set-Location $repoRoot
$adminUrl = ($GraphNodeUrl -replace ':\d+$','') + ':8020'

Write-Host "Graph Node (query): $GraphNodeUrl" -ForegroundColor Cyan
Write-Host "Graph Node (admin): $adminUrl" -ForegroundColor Cyan
Write-Host "IPFS:               $IpfsUrl" -ForegroundColor Cyan
Write-Host ""

# ---------- 0. 应用统一同步区块配置 ----------
Write-Step "0/5 Apply unified sync block config"
node "$repoRoot\scripts\apply-subgraph-sync-blocks.mjs" 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) { throw "apply-subgraph-sync-blocks.mjs failed" }
Write-Ok "subgraph-sync-blocks.json applied"

# ---------- 1. V3 ----------
if (-not $SkipV3) {
    Write-Step "1/5 Uniswap V3 subgraph"
    if (-not (Get-Command graph -ErrorAction SilentlyContinue)) {
        Write-Fail "Graph CLI not found. Install: npm install -g @graphprotocol/graph-cli"
        exit 1
    }
    Push-Location "$repoRoot\packages\uniswap-v3-subgraph"
    try {
        & ".\deploy.ps1" -GraphNodeUrl $GraphNodeUrl -GraphNodeAdminUrl $adminUrl -IpfsUrl $IpfsUrl 2>&1 | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "V3 deploy.ps1 failed" }
        Write-Ok "V3 deployed: $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v3"
    } finally { Pop-Location }
} else {
    Write-Warn "Skipping V3 (SkipV3)"
}

# ---------- 2. V2 ----------
if (-not $SkipV2) {
    Write-Step "2/5 Uniswap V2 subgraph"
    Push-Location "$repoRoot\packages\uniswap-v2-subgraph"
    try {
        & yarn build 2>&1 | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "yarn build failed" }
        & $cmdExe /c "yarn graph codegen v2-subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph codegen failed" }
        & $cmdExe /c "yarn graph build v2-subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph build failed" }
        & $cmdExe /c "yarn graph create uniswap/uniswap-v2 --node $adminUrl 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { Write-Warn "graph create (may already exist); continuing..." }
        & $cmdExe /c "yarn graph deploy --node $adminUrl --ipfs $IpfsUrl --version-label v0.0.1 uniswap/uniswap-v2 v2-subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph deploy failed" }
        Write-Ok "V2 deployed: $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v2"
    } finally { Pop-Location }
} else {
    Write-Warn "Skipping V2 (SkipV2)"
}

# ---------- 3. V4 (uses base network; graph-node must have base in ethereum env) ----------
if (-not $SkipV4) {
    Write-Step "3/5 Uniswap V4 subgraph (network: base)"
    Push-Location "$repoRoot\packages\uniswap-v4-subgraph"
    try {
        & $cmdExe /c "yarn codegen 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "yarn codegen failed" }
        & $cmdExe /c "yarn graph build 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph build failed" }
        & $cmdExe /c "yarn graph create uniswap/uniswap-v4 --node $adminUrl 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { Write-Warn "graph create (may already exist); continuing..." }
        & $cmdExe /c "yarn graph deploy --node $adminUrl --ipfs $IpfsUrl --version-label v0.0.1 uniswap/uniswap-v4 subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph deploy failed (ensure docker-compose graph-node has base in ethereum env)" }
        Write-Ok "V4 deployed: $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v4"
    } finally { Pop-Location }
} else {
    Write-Warn "Skipping V4 (SkipV4)"
}

# ---------- 4. Volume ----------
if (-not $SkipVolume) {
    Write-Step "4/5 Volume subgraph (volume/volume-mainnet)"
    # prepare:mainnet: run mustache from volume-subgraphs (has mustache dep) so we don't rely on subgraphs/volume being a workspace
    $volSub = "$repoRoot\packages\volume-subgraphs"
    Push-Location $volSub
    try {
        & $cmdExe /c "yarn exec mustache config/mainnet.json subgraphs/volume/subgraph.template.yaml > subgraphs/volume/subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "mustache subgraph.yaml failed" }
        & $cmdExe /c "yarn exec mustache config/mainnet.json subgraphs/volume/src/mapping.template.ts > subgraphs/volume/src/mapping.ts 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "mustache mapping.ts failed" }
        & $cmdExe /c "yarn exec mustache config/mainnet.json subgraphs/volume/src/services/rebase/rebase.template.ts > subgraphs/volume/src/services/rebase/rebase.ts 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "mustache rebase.ts failed" }
    } finally { Pop-Location }

    # Run graph CLI via cmd.exe so graph-cli's stderr (e.g. "- Apply migrations") doesn't trigger PowerShell error
    $graphExe = if (Test-Path "$repoRoot\node_modules\.bin\graph.cmd") { "`"$repoRoot\node_modules\.bin\graph.cmd`"" } else { "graph" }
    Push-Location "$repoRoot\packages\volume-subgraphs\subgraphs\volume"
    try {
        & $cmdExe /c "$graphExe codegen 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph codegen failed" }
        & $cmdExe /c "$graphExe build 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph build failed" }
        & $cmdExe /c "$graphExe create volume/volume-mainnet --node $adminUrl 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { Write-Warn "graph create (may already exist); continuing..." }
        & $cmdExe /c "$graphExe deploy --node $adminUrl --ipfs $IpfsUrl --version-label v0.0.1 volume/volume-mainnet subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph deploy failed" }
        Write-Ok "Volume deployed: $GraphNodeUrl/subgraphs/name/volume/volume-mainnet"
    } finally { Pop-Location }

    # ---------- 5. crvUSD ----------
    Write-Step "5/5 crvUSD subgraph (volume/crvusd-mainnet)"
    $graphExe = if (Test-Path "$repoRoot\node_modules\.bin\graph.cmd") { "`"$repoRoot\node_modules\.bin\graph.cmd`"" } else { "graph" }
    Push-Location "$repoRoot\packages\volume-subgraphs\subgraphs\crvusd"
    try {
        & $cmdExe /c "$graphExe codegen 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph codegen failed" }
        & $cmdExe /c "$graphExe build 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph build failed" }
        & $cmdExe /c "$graphExe create volume/crvusd-mainnet --node $adminUrl 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { Write-Warn "graph create (may already exist); continuing..." }
        & $cmdExe /c "$graphExe deploy --node $adminUrl --ipfs $IpfsUrl --version-label v0.0.1 volume/crvusd-mainnet subgraph.yaml 2>&1" | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "graph deploy failed" }
        Write-Ok "crvUSD deployed: $GraphNodeUrl/subgraphs/name/volume/crvusd-mainnet"
    } finally { Pop-Location }
} else {
    Write-Warn "Skipping Volume (SkipVolume)"
}

Write-Host ""
Write-Host "Done. Query endpoints:" -ForegroundColor Green
Write-Host "  V3:    $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v3" -ForegroundColor Cyan
if (-not $SkipV2) { Write-Host "  V2:    $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v2" -ForegroundColor Cyan }
if (-not $SkipV4) { Write-Host "  V4:    $GraphNodeUrl/subgraphs/name/uniswap/uniswap-v4" -ForegroundColor Cyan }
if (-not $SkipVolume) {
    Write-Host "  Volume: $GraphNodeUrl/subgraphs/name/volume/volume-mainnet" -ForegroundColor Cyan
    Write-Host "  crvUSD: $GraphNodeUrl/subgraphs/name/volume/crvusd-mainnet" -ForegroundColor Cyan
}
Write-Host ""
