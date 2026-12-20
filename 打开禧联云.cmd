@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0JavaMarried\start.ps1" -Open
if errorlevel 1 pause
endlocal
