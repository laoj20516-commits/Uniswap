@echo off
echo ====================================
echo FORCE CLEAN ALL LOGS AND CACHE
echo ====================================
echo.

echo [1] Removing Hardhat cache...
if exist cache rmdir /s /q cache
if exist .hh rmdir /s /q .hh

echo [2] Clearing artifacts...
if exist artifacts rmdir /s /q artifacts

echo [3] Clearing typechain types...
if exist typechain-types rmdir /s /q typechain-types

echo [4] Clearing ALL node_modules cache...
if exist node_modules\.cache rmdir /s /q node_modules\.cache
if exist .hardhat rmdir /s /q .hardhat

echo [5] FORCE CLEARING ALL LOG FILES...
echo      - logs directory
if exist logs\*.* del /f /q logs\*.*
if exist logs rmdir /s /q logs
mkdir logs

echo      - results directory
if exist results\*.* del /f /q results\*.*
if exist results\sessions\*.* del /f /q results\sessions\*.*
if exist results\sessions rmdir /s /q results\sessions
if not exist results\sessions mkdir results\sessions

echo      - root directory
del /f /q *.log 2>nul

echo.
echo [6] Creating clean cache directories...
mkdir cache
mkdir artifacts
mkdir logs

echo.
echo ====================================
echo Force clean complete!
echo ====================================
echo.
echo Next steps:
echo 1. Run: npx hardhat compile --force
echo 2. In a new terminal, run: npx hardhat node --no-deploy
echo 3. Finally, run: upgrade_batch.bat