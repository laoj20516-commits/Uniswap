# 快速清理 C 盘脚本（仅清理常见临时文件）
# 无需管理员权限

Write-Host "快速清理 C 盘临时文件..." -ForegroundColor Green

# 清理用户临时文件
$tempPaths = @(
    $env:TEMP,
    "$env:LOCALAPPDATA\Temp",
    "$env:USERPROFILE\AppData\Local\Temp"
)

foreach ($path in $tempPaths) {
    if (Test-Path $path) {
        Write-Host "清理: $path" -ForegroundColor Yellow
        Get-ChildItem -Path $path -Recurse -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } |
            Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
    }
}

# 清理回收站
Write-Host "清理回收站..." -ForegroundColor Yellow
Clear-RecycleBin -Force -ErrorAction SilentlyContinue

# 清理 npm/yarn 缓存
if (Get-Command npm -ErrorAction SilentlyContinue) {
    Write-Host "清理 npm 缓存..." -ForegroundColor Yellow
    npm cache clean --force 2>$null
}

if (Get-Command yarn -ErrorAction SilentlyContinue) {
    Write-Host "清理 yarn 缓存..." -ForegroundColor Yellow
    yarn cache clean 2>$null
}

# 显示磁盘空间
$disk = Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='C:'"
$freeSpaceGB = [math]::Round($disk.FreeSpace / 1GB, 2)
Write-Host "`nC 盘可用空间: $freeSpaceGB GB" -ForegroundColor Green

Write-Host "`n快速清理完成！" -ForegroundColor Green

