# One-click Windows setup and backup sync for this repository.
# Double-click run-setup-and-sync.cmd, or right-click this file and choose "Run with PowerShell".
# The first run clones the repository. That step needs network access.
$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/laoj20516-commits/my-uniswap-interface-main.git"
$Branch = "main"
$HomeDir = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
$DefaultRepo = Join-Path (Join-Path $HomeDir "repos") "my-uniswap-interface-main"

function Stop-SetupAndSync {
    param(
        [Parameter(Mandatory = $true)][string]$Message,
        [int]$Code = 1
    )
    Write-Host $Message
    exit $Code
}

function Test-SetupCommand {
    param([Parameter(Mandatory = $true)][string]$Name)
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Test-Python3 {
    if (Test-SetupCommand "py") {
        & py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 0) else 1)"
        if ($LASTEXITCODE -eq 0) { return $true }
    }
    foreach ($name in @("python", "python3")) {
        if (-not (Test-SetupCommand $name)) { continue }
        & $name -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 0) else 1)"
        if ($LASTEXITCODE -eq 0) { return $true }
    }
    return $false
}

function Get-SetupRepoPath {
    $scriptDir = $PSScriptRoot
    if ($scriptDir) {
        $candidate = Split-Path -Parent $scriptDir
        $gitDir = Join-Path $candidate ".git"
        $syncScript = Join-Path (Join-Path $candidate "scripts") "repo-sync.ps1"
        if ((Test-Path -LiteralPath $gitDir) -and (Test-Path -LiteralPath $syncScript)) {
            return (Resolve-Path -LiteralPath $candidate).Path
        }
    }
    return $DefaultRepo
}

function Invoke-SetupGit {
    param([Parameter(Mandatory = $true)][string[]]$GitArgs)
    & git @GitArgs
    if ($LASTEXITCODE -ne 0) {
        Stop-SetupAndSync "Git command failed: git $($GitArgs -join ' ')" $LASTEXITCODE
    }
}

Write-Host "Checking Git and Python 3..."

if (-not (Test-SetupCommand "git")) {
    Stop-SetupAndSync @"
Git was not found. Install Git, then run this script again.
Install command:
  winget install --id Git.Git -e
"@
}

if (-not (Test-Python3)) {
    Stop-SetupAndSync @"
Python 3 was not found. Install Python 3, then run this script again.
Install command:
  winget install --id Python.Python.3.12 -e
"@
}

$RepoPath = Get-SetupRepoPath
Write-Host "Repository path: $RepoPath"

if (-not (Test-Path -LiteralPath $RepoPath)) {
    $parent = Split-Path -Parent $RepoPath
    if (-not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent | Out-Null
    }
    Write-Host "Cloning $RepoUrl"
    Invoke-SetupGit -GitArgs @("clone", $RepoUrl, $RepoPath)
}

if (-not (Test-Path -LiteralPath (Join-Path $RepoPath ".git"))) {
    Stop-SetupAndSync "The path exists but is not a Git repository: $RepoPath"
}

Write-Host "Updating branch $Branch"
Invoke-SetupGit -GitArgs @("-C", $RepoPath, "fetch", "origin", $Branch)
Invoke-SetupGit -GitArgs @("-C", $RepoPath, "checkout", $Branch)
Invoke-SetupGit -GitArgs @("-C", $RepoPath, "pull", "--ff-only", "origin", $Branch)

$SyncScript = Join-Path (Join-Path $RepoPath "scripts") "repo-sync.ps1"
if (-not (Test-Path -LiteralPath $SyncScript)) {
    Stop-SetupAndSync "Sync script was not found: $SyncScript"
}

Write-Host "Running backup sync"
Push-Location -LiteralPath $RepoPath
try {
    & $SyncScript sync
    $syncCode = $LASTEXITCODE
} finally {
    Pop-Location
}

if ($syncCode -ne 0) {
    Stop-SetupAndSync "Backup sync failed with exit code $syncCode. See logs\repo-sync.log in $RepoPath" $syncCode
}

Write-Host "Backup sync completed."
Write-Host "Installing dependencies"
Push-Location -LiteralPath $RepoPath
try {
    if (Get-Command yarn -ErrorAction SilentlyContinue) {
        Write-Host "Running yarn install"
        & yarn install
        $installCode = $LASTEXITCODE
        $installer = "yarn install"
    } elseif (Get-Command npm -ErrorAction SilentlyContinue) {
        Write-Host "Yarn was not found. Running npm install instead."
        & npm install
        $installCode = $LASTEXITCODE
        $installer = "npm install"
    } else {
        Stop-SetupAndSync "Neither yarn nor npm was found. Install Node.js, then run this script again."
    }
} finally {
    Pop-Location
}

if ($installCode -ne 0) {
    Stop-SetupAndSync "$installer failed with exit code $installCode" $installCode
}

Write-Host "Dependency install completed with $installer."
Write-Host "Repository path: $RepoPath"
Write-Host "Backups: $(Join-Path (Join-Path $RepoPath 'backups') 'repo-sync')"
Write-Host "Log: $(Join-Path (Join-Path $RepoPath 'logs') 'repo-sync.log')"

if ($Host.Name -eq "ConsoleHost" -and [Environment]::UserInteractive) {
    Read-Host "Press Enter to close" | Out-Null
}
