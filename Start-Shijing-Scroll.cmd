@echo off
cd /d "%~dp0"
if not defined SHIJING_DB_PORT set "SHIJING_DB_PORT=15435"
if not exist "node_modules\next\dist\bin\next" (
  call pnpm.cmd install --frozen-lockfile
  if errorlevel 1 exit /b 1
)
node ".local-preview\start.mjs"
