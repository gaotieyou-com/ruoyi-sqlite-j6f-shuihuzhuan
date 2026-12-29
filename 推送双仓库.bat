@echo off
chcp 65001 >nul
setlocal
set "SCRIPT=%~dp0tools\push_repos.py"
set "PY=D:\Python310\python.exe"
if not exist "%PY%" set "PY=python"

"%PY%" -B "%SCRIPT%" %*
echo.
pause
