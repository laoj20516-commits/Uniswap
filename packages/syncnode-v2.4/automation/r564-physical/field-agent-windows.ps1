param(
  [ValidateSet('Install','Start','Status','Stop','Uninstall')][string]$Action = 'Status',
  [switch]$ApproveInventoryOnly
)
$ErrorActionPreference = 'Stop'
$agentHome = Join-Path $env:LOCALAPPDATA 'SyncNode\R564FieldAgent'
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'SyncNode Field Inventory.lnk'
$approvalPath = Join-Path $agentHome 'approval.json'
$stopPath = Join-Path $agentHome 'stop.flag'
function Start-FieldAgent {
  if (!(Test-Path -LiteralPath $approvalPath)) { throw 'Install and authorize the field agent first.' }
  $install = Get-Content -LiteralPath (Join-Path $agentHome 'install.json') -Raw | ConvertFrom-Json
  if (Test-Path -LiteralPath $stopPath) { Remove-Item -LiteralPath $stopPath }
  Start-Process -FilePath $install.python -ArgumentList @('-m','controller.field_agent','--state',('"' + $agentHome + '"')) -WorkingDirectory $agentHome -WindowStyle Hidden
}
switch ($Action) {
  'Install' {
    if (!$ApproveInventoryOnly) {
      Write-Host 'Installs a per-user background agent with sign-in startup. Enumerates only local device metadata every 30 seconds. No camera capture, serial opening, clicks, signing, broadcast or remote access.'
      if ((Read-Host 'Type I_AUTHORIZE_FIELD_INVENTORY_ONLY to authorize') -cne 'I_AUTHORIZE_FIELD_INVENTORY_ONLY') { throw 'Installation not authorized.' }
    }
    if (Test-Path -LiteralPath $approvalPath) { throw 'Already installed. Use Start or Uninstall first.' }
    $agentPython = Join-Path $PSScriptRoot '.venv\Scripts\pythonw.exe'
    if (!(Test-Path -LiteralPath $agentPython)) { throw 'Run setup-environment-windows.ps1 first.' }
    New-Item -ItemType Directory -Path $agentHome -Force | Out-Null
    # Limit the installation directory to this Windows user and SYSTEM.
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $agentHome /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Cannot restrict installation permissions.' }
    $moduleHome = Join-Path $agentHome 'controller'
    New-Item -ItemType Directory -Path $moduleHome -Force | Out-Null
    foreach ($name in @('__init__.py','device_discovery.py','field_agent.py')) {
      Copy-Item -LiteralPath (Join-Path $PSScriptRoot "controller\$name") -Destination (Join-Path $moduleHome $name)
    }
    @{scope='I_AUTHORIZE_FIELD_INVENTORY_ONLY';approvedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $approvalPath -Encoding UTF8
    @{python=$agentPython;dependencyRoot=$PSScriptRoot} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $agentHome 'install.json') -Encoding UTF8
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    $link.TargetPath = $agentPython
    $link.Arguments = '-m controller.field_agent --state "' + $agentHome + '"'
    $link.WorkingDirectory = $agentHome
    $link.WindowStyle = 7
    $link.Save()
    Start-FieldAgent
    Write-Host "Installed inventory-only agent: $agentHome"
  }
  'Start' { Start-FieldAgent }
  'Status' {
    $statusPath = Join-Path $agentHome 'status.json'
    if (!(Test-Path -LiteralPath $statusPath)) { throw 'No agent report yet.' }
    Get-Content -LiteralPath $statusPath -Raw
  }
  'Stop' { New-Item -ItemType File -Path $stopPath -Force | Out-Null }
  'Uninstall' {
    if (Test-Path -LiteralPath $agentHome) { New-Item -ItemType File -Path $stopPath -Force | Out-Null }
    if (Test-Path -LiteralPath $shortcutPath) { Remove-Item -LiteralPath $shortcutPath }
    if (Test-Path -LiteralPath $approvalPath) { Remove-Item -LiteralPath $approvalPath }
    Write-Host 'Authorization and startup removed. Agent exits within 30 seconds; local reports retained.'
  }
}
