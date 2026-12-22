@ECHO OFF
SETLOCAL
SET "YARN_IGNORE_PATH=1"
node "%~dp0scripts\dev\run-yarn.cjs" %*
EXIT /B %ERRORLEVEL%
