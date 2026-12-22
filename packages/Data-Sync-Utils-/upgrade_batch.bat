@echo off
echo ===========================================
echo Stable Contract Batch Upgrade Tool (English)
echo ===========================================

REM Check if hardhat node is running
echo Checking if local Hardhat node is running...
netstat -ano | findstr ":8545" > nul
if %errorlevel% neq 0 (
  echo [ERROR] Hardhat node not detected on port 8545
  echo Please start a hardhat node in another terminal:
  echo npx hardhat node
  exit /b 1
)

REM Set environment variables
set DEBUG=true
set MULTI=true
set DEPLOY=true
set BATCH_SIZE=50

REM Create logs directory if it doesn't exist
if not exist logs mkdir logs

echo Setting environment variables:
echo - DEBUG=true (for detailed error messages)
echo - MULTI=true (for batch upgrade mode)
echo - DEPLOY=true (to deploy new implementation)
echo - BATCH_SIZE=50 (for batch processing)

echo.
echo Using factory address: 0xe7f1725e7734ce288f8367e1bb143e90bb3f0512
echo Using upgrader address: 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266
echo.

REM Log file with timestamp
set timestamp=%date:~10,4%-%date:~4,2%-%date:~7,2%-%time:~0,2%-%time:~3,2%-%time:~6,2%
set timestamp=%timestamp: =0%
set logfile=logs\upgrade-batch-%timestamp%.log

echo Starting batch upgrade process...
echo Detailed logs will be saved to %logfile%
echo.

REM Run upgrade script and log output
npx hardhat run scripts/upgrade.ts --network localhost > %logfile% 2>&1

REM Check result
if %errorlevel% neq 0 (
  echo [FAILED] Upgrade process encountered errors
  echo Check the log file for details: %logfile%
  
  REM Display the last few lines of the log
  echo.
  echo Last few lines from log:
  echo -----------------------
  findstr "error Error ERROR failed FAILED" %logfile%
  echo -----------------------
) else (
  echo [SUCCESS] Upgrade process completed
  echo Check the log file for details: %logfile%
)

echo.
echo To view the complete log file, run: notepad %logfile%