# 生产环境清理脚本
# 此脚本用于清理项目，为生产环境部署做准备

# 设置错误时停止执行
$ErrorActionPreference = "Stop"

# 创建备份目录
$backupDir = "backup_$(Get-Date -Format 'yyyyMMdd_HHmmss')"
Write-Host "创建备份目录: $backupDir"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

# 定义需要备份的文件和目录
$itemsToBackup = @(
    ".env",
    ".env.privacy",
    ".env.example",
    "contracts/mocks",
    "test",
    "test-results",
    "cache",
    "artifacts",
    "logs",
    "results"
)

# 备份文件
foreach ($item in $itemsToBackup) {
    if (Test-Path $item) {
        Write-Host "备份: $item"
        Copy-Item -Path $item -Destination "$backupDir/$item" -Recurse -Force
    }
}

# 定义需要删除的文件和目录
$itemsToRemove = @(
    "test",
    "contracts/mocks",
    "test-results",
    "cache",
    "artifacts",
    "logs",
    "results",
    ".env",
    ".env.privacy",
    ".env.example",
    ".solhint.json",
    ".prettierrc",
    ".eslintignore",
    ".eslintrc.cjs",
    "fix-deps.bat",
    "clean-cache.bat",
    "clean-all.bat",
    "optimize-config.bat",
    "comprehensive-test.bat",
    "upgrade-drill.bat"
)

# 删除文件
foreach ($item in $itemsToRemove) {
    if (Test-Path $item) {
        Write-Host "删除: $item"
        Remove-Item -Path $item -Recurse -Force
    }
}

# 清理 node_modules 并重新安装生产依赖
Write-Host "清理并重新安装生产依赖..."
Remove-Item -Path "node_modules" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "yarn.lock" -Force -ErrorAction SilentlyContinue
yarn install --production

# 创建生产环境检查清单
$checklist = @"
生产环境部署检查清单：
1. 确保 .env.prod 文件已正确配置
2. 检查 hardhat.config.ts 中的网络配置
3. 验证所有合约地址是否正确
4. 确认所有必要的依赖都已安装
5. 检查 package.json 中的脚本命令
6. 验证部署脚本的权限设置
"@

# 保存检查清单
$checklist | Out-File -FilePath "production-checklist.txt" -Encoding UTF8

Write-Host "`n清理完成！"
Write-Host "所有文件已备份到: $backupDir"
Write-Host "请查看 production-checklist.txt 获取部署检查清单"
Write-Host "`n注意：请确保在部署前："
Write-Host "1. 检查 .env.prod 文件配置"
Write-Host "2. 运行必要的测试"
Write-Host "3. 验证所有合约地址"
Write-Host "4. 确认部署脚本权限" 