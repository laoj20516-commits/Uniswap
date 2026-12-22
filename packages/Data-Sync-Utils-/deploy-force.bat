@echo off
REM 强制部署节点的批处理文件（即使所有者已有节点）
REM 用法：deploy-force.bat [所有者地址]

set FORCE=true

if "%1"=="" (
  echo 未提供所有者地址，使用默认所有者
  npx hardhat run scripts/create.ts --network localhost
) else (
  echo 使用指定的所有者: %1
  set NODE_OWNER=%1
  npx hardhat run scripts/create.ts --network localhost
)