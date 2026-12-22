@echo off
REM 部署单个节点的批处理文件
REM 用法：deploy-node.bat [所有者地址]

if "%1"=="" (
  echo 未提供所有者地址，使用默认所有者
  npx hardhat run scripts/createNode.ts --network localhost
) else (
  echo 使用指定的所有者: %1
  set NODE_OWNER=%1
  npx hardhat run scripts/createNode.ts --network localhost
)