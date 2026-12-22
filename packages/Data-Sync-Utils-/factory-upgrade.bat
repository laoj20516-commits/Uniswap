@echo off
echo ============================================
echo Factory Contract Batch Upgrade Tool
echo ============================================
echo.

REM 设置环境变量
set MULTI=true
set DEPLOY=true
set DEBUG=true
set FORCE=true

echo Factory contract upgrader will use the factory contract
echo to upgrade all nodes, not attempting to upgrade each node directly.
echo.
echo This script uses the deployer account (first Hardhat account).
echo Factory address: 0xe7f1725e7734ce288f8367e1bb143e90bb3f0512
echo Deployer address: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
echo.

echo Creating logs directory if needed...
if not exist logs mkdir logs

echo.
echo Starting batch upgrade through factory contract...
echo Logs will be saved to logs\factory-upgrade.log
echo.

REM 使用工厂合约进行批量升级
npx hardhat run scripts/upgrade-with-factory.ts --network localhost > logs\factory-upgrade.log 2>&1

echo.
echo Upgrade process complete. Check logs\factory-upgrade.log for details.
echo.

REM 显示日志的最后几行
echo Last few lines from log:
echo -------------------------------------------
type logs\factory-upgrade.log | findstr /n .
echo -------------------------------------------
echo.

echo To view full log, run: notepad logs\factory-upgrade.log