# UTF-8 without BOM — safe for package.json and other JSON consumed by Node/Corepack.
# Windows PowerShell 5.x: Set-Content/Out-File -Encoding UTF8 emit a BOM; PS 7+ utf8 is often no-BOM but this stays consistent.

function Write-Utf8NoBomFile {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$Content
  )
  $fullPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
  $dir = [System.IO.Path]::GetDirectoryName($fullPath)
  if ($dir -and -not [System.IO.Directory]::Exists($dir)) {
    [void][System.IO.Directory]::CreateDirectory($dir)
  }
  $utf8 = [System.Text.UTF8Encoding]::new($false)
  [System.IO.File]::WriteAllText($fullPath, $Content, $utf8)
}

function Write-Utf8NoBomJson {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][object]$InputObject,
    [int]$Depth = 100
  )
  $json = $InputObject | ConvertTo-Json -Depth $Depth
  Write-Utf8NoBomFile -Path $Path -Content $json
}
