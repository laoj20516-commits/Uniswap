@echo off
REM 使用工厂合约部署者地址批量升级所有节点的批处理文件
REM 用法：batch-upgrade-nodes.bat [并发数] [批次大小]

set MULTI=true
set DEPLOY=true
REM 确保使用工厂合约部署者地址(第一个Hardhat账户)
set USE_DEPLOYER=true

if "%1"=="" (
  echo 使用默认并发数
) else (
  echo 使用指定的并发数: %1
  set CONCURRENCY=%1
)

if "%2"=="" (
  echo 使用默认批次大小
) else (
  echo 使用指定的批次大小: %2
  set BATCH_SIZE=%2
)

echo 使用工厂合约部署者地址执行批量升级操作...
npx hardhat run scripts/upgrade.ts --network localhost