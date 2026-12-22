@echo off
cd /d "%~dp0"
node server/lab/unified150.mjs
if errorlevel 1 pause
