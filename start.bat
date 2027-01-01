@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS with npm, then run start.bat again.
  pause
  exit /b 1
)
if not defined PORT set "PORT=3000"
echo Building the Vite client and starting REDOX Lab. Open the localhost URL printed below.
node server.js
set "status=%errorlevel%"
popd
if not "%status%"=="0" pause
exit /b %status%
