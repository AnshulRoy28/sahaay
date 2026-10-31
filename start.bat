@echo off
rem Runs Sahaay locally at http://localhost:5173 (Ctrl+C to stop).
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install || goto :fail
)
start "" http://localhost:5173
call npm run dev
goto :eof

:fail
echo npm install failed.
pause
