@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || (
  echo 无法进入游戏目录，请检查路径。
  pause
  exit /b 1
)

set "missing="
where node.exe >nul 2>&1 || set "missing=1"
where npm.cmd >nul 2>&1 || set "missing=1"
if not defined missing (
  node --version || set "missing=1"
  call npm --version || set "missing=1"
)
if defined missing (
  echo 找不到可用的 Node.js 或 npm，请安装 Node.js 24 LTS（含 npm）后再试。
  pause
  exit /b 1
)

set "installDeps="
for %%T in (vite tsx tsc) do if not exist "node_modules\.bin\%%T.cmd" set "installDeps=1"
if not exist "node_modules\@types\node\package.json" set "installDeps=1"
if defined installDeps (
  echo 正在安装项目依赖，请稍候...
  call npm install --include=dev --no-audit --no-fund
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络和上方 npm 日志。
    pause
    exit /b 1
  )
)

if /i "%~1"=="--check" (
  call npm run check && call npm run self-test
  if errorlevel 1 (
    echo 检查失败，请查看上方日志。
    pause
    exit /b 1
  )
  echo 类型检查和规则自测通过。
  pause
  exit /b 0
)

node start-dev.mjs
if errorlevel 1 (
  echo 启动失败，请查看上方日志。
  pause
  exit /b 1
)
exit /b 0
