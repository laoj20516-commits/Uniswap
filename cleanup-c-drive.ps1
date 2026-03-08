# C盘清理脚本
# 请以管理员权限运行 PowerShell，然后执行此脚本

Write-Host "开始清理 C 盘..." -ForegroundColor Green

# 1. 清理 Windows 临时文件
Write-Host "`n1. 清理 Windows 临时文件..." -ForegroundColor Yellow
$tempPath = $env:TEMP
$windowsTemp = "$env:SystemRoot\Temp"
Get-ChildItem -Path $tempPath -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
Get-ChildItem -Path $windowsTemp -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
Write-Host "临时文件清理完成" -ForegroundColor Green

# 2. 清理系统缓存
Write-Host "`n2. 清理系统缓存..." -ForegroundColor Yellow
# DNS 缓存
try {
    cmd /c "ipconfig /flushdns" 2>$null | Out-Null
} catch {
    # 忽略错误
}
# 预读文件
Get-ChildItem "$env:SystemRoot\Prefetch" -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
Write-Host "系统缓存清理完成" -ForegroundColor Green

# 3. 清理回收站
Write-Host "`n3. 清理回收站..." -ForegroundColor Yellow
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
Write-Host "回收站清理完成" -ForegroundColor Green

# 4. 清理 Windows Update 下载文件
Write-Host "`n4. 清理 Windows Update 文件..." -ForegroundColor Yellow
Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue
Remove-Item "$env:SystemRoot\SoftwareDistribution\Download\*" -Recurse -Force -ErrorAction SilentlyContinue
Start-Service -Name wuauserv -ErrorAction SilentlyContinue
Write-Host "Windows Update 文件清理完成" -ForegroundColor Green

# 5. 清理浏览器缓存（Chrome, Edge）
Write-Host "`n5. 清理浏览器缓存..." -ForegroundColor Yellow
$chromeCache = "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Cache"
$edgeCache = "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Cache"
if (Test-Path $chromeCache) {
    Get-ChildItem -Path $chromeCache -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
    Write-Host "Chrome 缓存清理完成" -ForegroundColor Green
}
if (Test-Path $edgeCache) {
    Get-ChildItem -Path $edgeCache -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
    Write-Host "Edge 缓存清理完成" -ForegroundColor Green
}

# 6. 清理 npm 缓存（如果使用 Node.js）
Write-Host "`n6. 清理 npm 缓存..." -ForegroundColor Yellow
if (Get-Command npm -ErrorAction SilentlyContinue) {
    npm cache clean --force
    Write-Host "npm 缓存清理完成" -ForegroundColor Green
}

# 7. 清理 yarn 缓存（如果使用 Yarn）
Write-Host "`n7. 清理 yarn 缓存..." -ForegroundColor Yellow
if (Get-Command yarn -ErrorAction SilentlyContinue) {
    yarn cache clean
    Write-Host "yarn 缓存清理完成" -ForegroundColor Green
}

# 8. 使用磁盘清理工具
Write-Host "`n8. 运行 Windows 磁盘清理..." -ForegroundColor Yellow
Write-Host "提示: 将打开磁盘清理工具，请手动选择要清理的项目" -ForegroundColor Cyan
Start-Process cleanmgr.exe -ArgumentList "/d C:" -ErrorAction SilentlyContinue

# 9. 显示清理后的磁盘空间
Write-Host "`n9. 检查磁盘空间..." -ForegroundColor Yellow
$disk = Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='C:'"
$freeSpaceGB = [math]::Round($disk.FreeSpace / 1GB, 2)
$totalSpaceGB = [math]::Round($disk.Size / 1GB, 2)
$usedSpaceGB = [math]::Round(($disk.Size - $disk.FreeSpace) / 1GB, 2)
$freePercent = [math]::Round(($disk.FreeSpace / $disk.Size) * 100, 2)

Write-Host "`n=== C 盘空间信息 ===" -ForegroundColor Cyan
Write-Host "总容量: $totalSpaceGB GB" -ForegroundColor White
Write-Host "已使用: $usedSpaceGB GB" -ForegroundColor White
$percentChar = [char]37
$availableSpaceMsg = "可用空间: $($freeSpaceGB) GB ($($freePercent))$percentChar"
Write-Host $availableSpaceMsg -ForegroundColor White

Write-Host "`n清理完成！" -ForegroundColor Green

