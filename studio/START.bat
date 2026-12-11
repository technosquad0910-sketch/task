@echo off
chcp 65001 >nul
cd /d "%~dp0"
title My Studio - do not close while working
if not exist ".venv\Scripts\python.exe" (
  echo.
  echo The studio is NOT INSTALLED yet.
  echo First run INSTALL.bat in this folder and wait until it says it is done.
  echo.
  pause
  exit /b 1
)
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
set HF_HUB_DISABLE_SYMLINKS_WARNING=1
echo Starting the studio... the browser will open at http://127.0.0.1:7860
echo Do NOT close this window while you work.
echo.
".venv\Scripts\python.exe" app\server.py
echo.
echo The studio stopped. If there is an error above, send it to Claude.
pause
