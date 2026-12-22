# Deploy-FromFile.ps1
# 从addresses.txt文件批量部署节点的PowerShell脚本
# 用法：./Deploy-FromFile.ps1 [并发数] [批次大小]

param (
    [int]$concurrency = 0,
    [int]$batchSize = 0
)

# 设置环境变量
$env:MULTI = "true"
$env:NODE_FILE = "addresses.txt"

# 设置并发数
if ($concurrency -gt 0) {
    Write-Host "使用指定的并发数: $concurrency"
    $env:CONCURRENCY = $concurrency
} else {
    Write-Host "使用默认并发数"
}

# 设置批次大小
if ($batchSize -gt 0) {
    Write-Host "使用指定的批次大小: $batchSize"
    $env:BATCH_SIZE = $batchSize
} else {
    Write-Host "使用默认批次大小"
}

Write-Host "从 addresses.txt 文件加载地址进行批量部署..."
npx hardhat run scripts/createNode.ts --network localhost