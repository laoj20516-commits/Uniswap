@echo off
echo ===== Permit2 性能监控工具 =====
echo.
echo 选择监控模式:
echo 1. 单次扫描
echo 2. 实时监控
echo 3. 启动Web仪表盘
echo.

set /p mode="请输入选项 [1-3]: "

if "%mode%"=="1" (
  echo 正在执行单次扫描...
  npx hardhat run scripts/permit2-performance-monitor.ts --network localhost
) else if "%mode%"=="2" (
  echo 正在启动实时监控...
  npx hardhat run scripts/permit2-performance-monitor.ts --network localhost -- --watch
) else if "%mode%"=="3" (
  echo 正在启动Web仪表盘...
  npx hardhat run scripts/permit2-performance-monitor.ts --network localhost -- --dashboard
) else (
  echo 无效选项!
  exit /b 1
)