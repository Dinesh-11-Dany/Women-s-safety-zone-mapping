@echo off
title SafeRoute (WSZM) App Launcher
cd /d "%~dp0"

REM Start Node.js server minimized if port 3000 is not already listening
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if errorlevel 1 (
  start "SafeRoute Server" /min cmd /c "node server.js"
  timeout /t 2 /nobreak >nul
)

REM Open in standalone PWA App window (Edge or Chrome), fallback to default browser
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3000
  exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3000
  exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000
  exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000
  exit /b 0
)

start "" http://localhost:3000
