@echo off
setlocal
cd /d "%~dp0automation\offline-lab152"
node ..\..\..\..\node_modules\typescript\bin\tsc -p tsconfig.json
if errorlevel 1 exit /b 1
node verify.mjs
exit /b %errorlevel%
