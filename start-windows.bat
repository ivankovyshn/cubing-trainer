@echo off
rem Double-click to start the trainer. Closing this window stops it.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Потрібен Node.js. Встанови його з https://nodejs.org і запусти цей файл ще раз.
  pause
  exit /b 1
)
node server.mjs --open
pause
