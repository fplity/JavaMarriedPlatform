@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0start.ps1" -Preview
if errorlevel 1 pause
endlocal
