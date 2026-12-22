# PowerShell脚本 - 使用工厂合约部署者地址批量升级所有节点
# 适用于PowerShell环境

# 设置环境变量
$env:MULTI="true"
$env:DEPLOY="true"
$env:USE_DEPLOYER="true"

Write-Host "使用工厂合约部署者地址执行批量升级..."
Write-Host "当前环境: $env:NODE_ENV"
Write-Host "设置环境变量: MULTI=true, DEPLOY=true"

# 执行Hardhat脚本
npx hardhat run scripts/upgrade.ts --network localhost