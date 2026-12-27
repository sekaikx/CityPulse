@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.18 or newer and try again.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
echo WorldSignal is running locally. Leave this window open while you use the map.
call npm run preview -- --open --port 4173
if errorlevel 1 goto failed
exit /b 0
:failed
echo WorldSignal did not start. Check the messages above.
pause
exit /b 1
