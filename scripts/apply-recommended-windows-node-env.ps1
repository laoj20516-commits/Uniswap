# Applies long-term stable Windows settings for npm 11 + node-gyp:
# - Removes npm_config_* env vars that npm 11 rejects (build-from-source, msvs-version, etc.)
# - Sets User PYTHON to the first resolvable python.exe
# - Optionally clears invalid Machine PYTHON (needs admin)
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/apply-recommended-windows-node-env.ps1

$ErrorActionPreference = 'Stop'

function Resolve-PythonExe {
  $candidates = @(
    'C:\Program Files\Python310\python.exe',
    'C:\Program Files\Python311\python.exe',
    'C:\Program Files\Python312\python.exe'
  )
  foreach ($p in $candidates) {
    if (Test-Path -LiteralPath $p) {
      return $p
    }
  }
  try {
    $py = Get-Command python -ErrorAction Stop | Select-Object -First 1 -ExpandProperty Source
    if ($py -and (Test-Path -LiteralPath $py)) {
      return $py
    }
  } catch {}
  return $null
}

function Remove-UserEnvIfPresent {
  param([string]$Name)
  $cur = [System.Environment]::GetEnvironmentVariable($Name, 'User')
  if ($null -ne $cur -and $cur -ne '') {
    [System.Environment]::SetEnvironmentVariable($Name, $null, 'User')
    Write-Host "Removed User env: $Name"
  }
}

if ($PSVersionTable.PSVersion.Major -lt 5) {
  Write-Error 'PowerShell 5+ required.'
  exit 1
}

Write-Host 'Removing legacy npm_config_* User env vars (npm 11 rejects these)...'
Remove-UserEnvIfPresent 'npm_config_msvs_version'
Remove-UserEnvIfPresent 'npm_config_build_from_source'
Remove-UserEnvIfPresent 'npm_config_python'

$resolved = Resolve-PythonExe
if (-not $resolved) {
  Write-Warning 'Could not find python.exe; install Python 3.x or set User PYTHON manually.'
  exit 2
}

[System.Environment]::SetEnvironmentVariable('PYTHON', $resolved, 'User')
Write-Host "Set User PYTHON=$resolved"

$machinePython = [System.Environment]::GetEnvironmentVariable('PYTHON', 'Machine')
if ($machinePython -and -not (Test-Path -LiteralPath $machinePython)) {
  Write-Warning "Machine PYTHON points to missing path: $machinePython"
  try {
    [System.Environment]::SetEnvironmentVariable('PYTHON', $null, 'Machine')
    Write-Host 'Removed invalid Machine PYTHON.'
  } catch {
    Write-Warning 'Could not remove Machine PYTHON without elevation. Run this script once as Administrator, or delete PYTHON under System environment variables.'
  }
}

# Drop stale npm_config_* from this process (often inherited from the IDE parent).
Remove-Item Env:\npm_config_msvs_version -ErrorAction SilentlyContinue
Remove-Item Env:\npm_config_build_from_source -ErrorAction SilentlyContinue
Remove-Item Env:\npm_config_python -ErrorAction SilentlyContinue

Write-Host 'Done. Registry is updated; this session had stale npm_config_* cleared.'
Write-Host 'Cursor/VS Code: open a NEW integrated terminal so .vscode/settings.json can unset npm_config_* (null).'
Write-Host 'Native addons (canvas / cpu-features): after yarn install, root postinstall runs yarn ensure:native-deps.'
Write-Host 'Manual: yarn ensure:native-deps   Docs: docs/TROUBLESHOOTING.md'
