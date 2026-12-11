@echo off
chcp 65001 >nul
cd /d "%~dp0"
title INSTALL - My Studio
echo ============================================
echo   INSTALL - My Studio
echo   Folder: %~dp0
echo ============================================
echo.
if not exist "%~dp0windows\install.ps1" (
  echo ERROR: the file windows\install.ps1 was not found.
  echo You probably started INSTALL.bat from INSIDE the zip archive.
  echo Right click the zip - "Extract All" - then open the extracted folder and run INSTALL.bat again.
  echo.
  pause
  exit /b 1
)
echo Starting installation. This takes 15-40 minutes. Do not close this window.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\install.ps1"
echo.
echo ============================================
echo   Installer finished (code %errorlevel%). Read the messages above.
echo ============================================
pause
