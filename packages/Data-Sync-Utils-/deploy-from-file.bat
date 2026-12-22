@echo off
REM 从addresses.txt文件批量部署节点的批处理文件
REM 用法：deploy-from-file.bat [并发数] [批次大小]

set MULTI=true
set NODE_FILE=addresses.txt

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

echo 从 addresses.txt 文件加载地址进行批量部署...
npx hardhat run scripts/createNode.ts --network localhost