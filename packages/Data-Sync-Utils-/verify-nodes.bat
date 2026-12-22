@echo off
REM 验证所有节点的状态
REM 用法：verify-nodes.bat [网络名称]

if "%1"=="" (
  echo 使用默认网络: localhost
  npx hardhat run scripts/verify-nodes.ts --network localhost
) else (
  echo 使用指定的网络: %1
  npx hardhat run scripts/verify-nodes.ts --network %1
)

echo 验证完成，结果已保存到 results 目录