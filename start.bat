@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || goto :failed

where node.exe >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
node --version || goto :missing
call npm --version || goto :missing

if not exist "node_modules\" goto :install
for %%T in (vite tsx tsc) do if not exist "node_modules\.bin\%%T.cmd" goto :install
if exist "node_modules\@types\node\package.json" goto :ready

:install
echo 正在安装项目依赖，请稍候...
call npm install --include=dev --no-audit --no-fund
if errorlevel 1 (
  echo 依赖安装失败，请检查网络和上方 npm 日志。
  goto :failed
)

:ready
if /i "%~1"=="--check" goto :check
node start-dev.mjs
if errorlevel 1 goto :failed
exit /b 0

:check
call npm run check || goto :failed
call npm run self-test || goto :failed
echo 类型检查和规则自测通过。
pause
exit /b 0

:missing
echo 找不到可用的 Node.js 或 npm，请安装 Node.js 24 LTS（含 npm）后再试。
:failed
echo 操作失败，错误信息见上方。
pause
exit /b 1
