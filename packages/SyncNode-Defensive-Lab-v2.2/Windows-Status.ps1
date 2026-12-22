param([ValidateSet('Diagnose','Stop')][string]$Action = 'Diagnose')
$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8765'
try {
    $page = Invoke-WebRequest -Uri "$base/" -UseBasicParsing -TimeoutSec 5 -MaximumRedirection 0
    if ($page.Content -notmatch 'name="lab-token" content="([A-Za-z0-9_-]{43})"') {
        throw 'SyncNode dashboard token missing.'
    }
    $headers = @{ 'X-Lab-Token' = $Matches[1] }
    $status = Invoke-RestMethod -Uri "$base/api/v21/status" -Headers $headers -TimeoutSec 5 -MaximumRedirection 0
    if ($status.scope -ne 'SYNTHETIC_ONLY') { throw 'Unexpected dashboard scope.' }
    if ($Action -eq 'Stop') {
        $headers.Origin = $base
        Invoke-RestMethod -Method Post -Uri "$base/api/v21/shutdown" -Headers $headers -TimeoutSec 5 -MaximumRedirection 0
        return
    }
    $status | Select-Object scope, active, last | ConvertTo-Json -Depth 6
} catch {
    Write-Error "SyncNode dashboard check failed. $($_.Exception.Message)"
    exit 1
}

