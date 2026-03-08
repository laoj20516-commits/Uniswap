# 清理 Cursor 缓存（请先完全退出 Cursor 后再运行）
# Clear Cursor cache - close Cursor completely before running

$cursorRoaming = "$env:APPDATA\Cursor"
if (-not (Test-Path $cursorRoaming)) {
    Write-Host "Cursor Roaming not found: $cursorRoaming" -ForegroundColor Yellow
    exit 0
}

$cacheFolders = @(
    "Cache",
    "CachedData",
    "Code Cache",
    "GPUCache",
    "blob_storage",
    "Network",
    "Service Worker",
    "Session Storage",
    "Partitions",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "Crashpad",
    "sentry",
    "CachedConfigurations"
)

Write-Host "Clearing Cursor cache..." -ForegroundColor Cyan
foreach ($name in $cacheFolders) {
    $path = Join-Path $cursorRoaming $name
    if (Test-Path $path) {
        try {
            Remove-Item -Path $path -Recurse -Force -ErrorAction Stop
            Write-Host "  Deleted: $name" -ForegroundColor Green
        } catch {
            Write-Host "  Skip (in use): $name" -ForegroundColor Yellow
        }
    }
}
Write-Host "Done. Restart Cursor." -ForegroundColor Cyan
