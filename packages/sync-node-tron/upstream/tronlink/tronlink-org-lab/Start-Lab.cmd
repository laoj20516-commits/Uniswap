@echo off
cd /d "%~dp0"
echo Starting SyncNode Lab on 0.0.0.0:4174 ...
echo Prefer this script or: node server.cjs
echo (yarn run dev also maps to node server.cjs)
node server.cjs
pause
