@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is nodig voor de server. Download gratis: https://nodejs.org
  echo Zonder server kun je ook gewoon index.html openen (dan werkt alles op deze computer).
  pause
  exit /b 1
)
start "" http://localhost:8080
node server.js 8080
pause
