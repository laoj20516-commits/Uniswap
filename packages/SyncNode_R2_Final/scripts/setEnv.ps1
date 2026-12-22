# Sets KEY=VALUE pairs in .env in place (replaces an existing line, else appends). Never prints values.
param(
  [Parameter(Mandatory = $true)][hashtable]$Values,
  [string]$Path = ".env"
)
$lines = New-Object 'System.Collections.Generic.List[string]'
if (Test-Path $Path) { $lines.AddRange([string[]](Get-Content $Path)) }
foreach ($key in $Values.Keys) {
  $entry = "$key=$($Values[$key])"
  $index = -1
  for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match "^\s*$([regex]::Escape($key))\s*=") { $index = $i; break } }
  if ($index -ge 0) {
    $lines[$index] = $entry
    for ($j = $lines.Count - 1; $j -gt $index; $j--) { if ($lines[$j] -match "^\s*$([regex]::Escape($key))\s*=") { $lines.RemoveAt($j) } }
  } else {
    $lines.Add($entry)
  }
  Write-Output "set $key"
}
[IO.File]::WriteAllText((Resolve-Path -LiteralPath $Path), (($lines -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
