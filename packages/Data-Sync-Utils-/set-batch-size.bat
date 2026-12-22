@echo off
REM 设置所有节点的批处理大小为默认值50的批处理文件
REM 用法：set-batch-size.bat [网络名称]

if "%1"=="" (
  echo 使用默认网络: localhost
  npx hardhat run scripts/set-batch-size.ts --network localhost
) else (
  echo 使用指定的网络: %1
  npx hardhat run scripts/set-batch-size.ts --network %1
)

echo 批处理大小设置完成，请查看results目录下的批处理结果文件