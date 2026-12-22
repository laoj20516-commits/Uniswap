@echo off
setlocal
cd /d "%~dp0automation\offline-lab152"
set "PORT=18783"
set "LAB_DB=:memory:"
set "LAB_TEST_CLOCK="
node ..\..\..\..\node_modules\typescript\bin\tsc -p tsconfig.json
if errorlevel 1 goto fail
echo Offline LAB only. Open http://127.0.0.1:18783/
node dist/server.js
if not errorlevel 1 exit /b 0
:fail
echo Offline LAB stopped. Check the error above.
pause
exit /b 1
