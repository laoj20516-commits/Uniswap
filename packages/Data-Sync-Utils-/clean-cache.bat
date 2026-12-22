@echo off
rem DataSync Tool - Cache Cleaning Script
setlocal enabledelayedexpansion

echo ====================================
echo DataSync Tool - Cache Cleaner
echo ====================================
echo.

rem Parameter handling
set FORCE_MODE=false
set REBUILD=false
set CLEAN_ENCODING=false
set CLEAN_DIST=false
set CLEAN_TEST=false
set CLEAN_DEPLOYMENTS=false

:PARSE_ARGS
if "%~1"=="" goto CONTINUE
if /I "%~1"=="--force" (
    set FORCE_MODE=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--rebuild" (
    set REBUILD=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--clean-encoding" (
    set CLEAN_ENCODING=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--clean-dist" (
    set CLEAN_DIST=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--clean-test" (
    set CLEAN_TEST=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--clean-deployments" (
    set CLEAN_DEPLOYMENTS=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--all" (
    set FORCE_MODE=true
    set CLEAN_ENCODING=true
    set CLEAN_DIST=true
    set CLEAN_TEST=true
    set CLEAN_DEPLOYMENTS=true
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--help" (
    echo Usage:
    echo   clean-cache.bat [options]
    echo.
    echo Options:
    echo   --force             Force clean all cache without confirmation
    echo   --rebuild           Auto rebuild contracts after cleaning
    echo   --clean-encoding    Clean encoding related files and caches
    echo   --clean-dist        Clean compiled TypeScript output in dist folder
    echo   --clean-test        Clean test results and coverage data
    echo   --clean-deployments Clean temporary deployment files (preserves main deployments)
    echo   --all               Clean everything (implies all cleaning options)
    echo   --help              Show this help message
    exit /b 0
)
shift
goto PARSE_ARGS

:CONTINUE

rem Confirm operation
if not "%FORCE_MODE%"=="true" (
    set /p CONFIRM="This will clear all cache and temp files. Continue? (y/N) "
    if /I not "!CONFIRM!"=="y" (
        echo Operation cancelled.
        exit /b 0
    )
)

echo [1] Removing Hardhat cache...
if exist cache rmdir /s /q cache
if exist .hh rmdir /s /q .hh
echo Cache directory cleaned.

echo [2] Clearing artifacts...
if exist artifacts rmdir /s /q artifacts
echo Artifacts directory cleaned.

echo [3] Clearing typechain types...
if exist typechain-types rmdir /s /q typechain-types
echo Typechain types cleaned.

echo [4] Clearing node_modules cache...
if exist node_modules\.cache rmdir /s /q node_modules\.cache
echo Node modules cache cleaned.

echo [5] Clearing Hardhat config cache...
if exist .hardhat rmdir /s /q .hardhat
echo Hardhat config cache cleaned.

echo [6] Clearing log files...
if exist logs\*.log del /q logs\*.log
if exist logs\*.json del /q logs\*.json
echo Log files cleaned.

echo [7] Resetting logs directory...
if exist logs rmdir /s /q logs
mkdir logs
echo Logs directory reset.

echo [8] Clearing results directory...
if exist results\sessions rmdir /s /q results\sessions
if not exist results\sessions mkdir results\sessions
if exist results\*.log del /q results\*.log
if exist results\*.json del /q results\*.json
echo Results directory cleaned.

echo [9] Clearing root temporary files...
del /q *.log 2>nul
echo Temporary files cleaned.

echo [10] Clearing deployment temp files...
if exist deployments\*-deployment-temp.json del /q deployments\*-deployment-temp.json
echo Deployment temp files cleaned.

rem Additional test-related cleaning
if "%CLEAN_TEST%"=="true" (
    echo [11] Cleaning test results and coverage...
    
    echo      - Clearing test results directory...
    if exist test-results rmdir /s /q test-results
    
    echo      - Clearing coverage data...
    if exist coverage rmdir /s /q coverage
    if exist coverage.json del /q coverage.json
    if exist .nyc_output rmdir /s /q .nyc_output
    
    echo      - Clearing gas reports...
    if exist gas-report.txt del /q gas-report.txt
    
    echo Test results and coverage cleaned.
)

rem Additional deployments cleaning
if "%CLEAN_DEPLOYMENTS%"=="true" (
    echo [12] Cleaning deployment files...
    
    echo      - Clearing temporary deployment files...
    if exist deployments\*-temp*.json del /q deployments\*-temp*.json
    if exist deployments\*-mock*.json del /q deployments\*-mock*.json
    if exist deployments\*-update-result.json del /q deployments\*-update-result.json
    if exist deployments\*-upgrade-result.json del /q deployments\*-upgrade-result.json
    
    echo      - Preserving main deployment files...
    echo        Note: Main deployment files like localhost-deployment.json are preserved
    
    echo Deployment files cleaned.
)

rem Additional encoding-related cleaning steps
if "%CLEAN_ENCODING%"=="true" (
    echo [13] Clearing encoding-related files...

    echo      - Clearing source maps...
    if exist artifacts\**\*.dbg.json del /s /q artifacts\**\*.dbg.json 2>nul
    
    echo      - Clearing AST files...
    if exist artifacts\**\*.ast del /s /q artifacts\**\*.ast 2>nul
    
    echo Encoding-related files cleaned.
)

rem Cleaning compiled TypeScript output
if "%CLEAN_DIST%"=="true" (
    echo [14] Cleaning compiled TypeScript output...
    
    echo      - Clearing dist directory...
    if exist dist rmdir /s /q dist
    
    echo      - Clearing other compiled JS files...
    if exist scripts\*.js del /s /q scripts\*.js 2>nul
    if exist scripts\*.js.map del /s /q scripts\*.js.map 2>nul
    if exist scripts\**\*.js del /s /q scripts\**\*.js 2>nul
    if exist scripts\**\*.js.map del /s /q scripts\**\*.js.map 2>nul
    
    echo      - Clearing utils compiled files...
    if exist utils\*.js del /s /q utils\*.js 2>nul
    if exist utils\*.js.map del /s /q utils\*.js.map 2>nul
    
    echo Compiled TypeScript output cleaned.
)

echo.
echo Creating new cache directories...
mkdir cache 2>nul
mkdir artifacts 2>nul
if not exist logs mkdir logs 2>nul
if not exist results\sessions mkdir results\sessions 2>nul

echo.
echo ====================================
echo Cache cleaning complete!
echo ====================================
echo.
echo Next steps:
echo 1. Rebuild contracts: npx hardhat compile --force
echo 2. In a new terminal run: npx hardhat node
echo 3. Then run upgrade script: upgrade_batch.bat
echo.

if "%REBUILD%"=="true" (
    echo Rebuilding contracts...
    npx hardhat compile --force
    if !ERRORLEVEL! neq 0 (
        echo Compilation failed, please check errors manually.
        exit /b !ERRORLEVEL!
    ) else (
        echo Compilation complete.
    )
)

exit /b 0