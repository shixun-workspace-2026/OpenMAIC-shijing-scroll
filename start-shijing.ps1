#Requires -Version 5.1
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  诗境 (Shijing) · 一键环境初始化与启动脚本" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

# 1. Check Node.js & pnpm
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "未检测到 Node.js，请先安装 Node.js >= 22.19.0 (https://nodejs.org/)"
}
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  Write-Host "[1/5] 未检测到 pnpm，尝试通过 corepack 启用..." -ForegroundColor Yellow
  corepack enable
  corepack prepare pnpm@10.28.0 --activate
}

# 2. Install dependencies if needed
if (-not (Test-Path "node_modules")) {
  Write-Host "[2/5] 首次运行，正在安装依赖并编译内部包 (pnpm install)..." -ForegroundColor Yellow
  pnpm install
} else {
  Write-Host "[2/5] 检测到 node_modules 已存在，跳过安装。" -ForegroundColor Green
}

# 3. Load .env.local into current process env
if (Test-Path ".env.local") {
  Get-Content ".env.local" | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $idx = $line.IndexOf("=")
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim()
      [Environment]::SetEnvironmentVariable($k, $v, "Process")
    }
  }
}

# 4. Ensure PostgreSQL is running (try Docker pnpm db:up if port 5432 is not open)
$pgReady = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $iar = $tcp.BeginConnect("127.0.0.1", 5432, $null, $null)
  $pgReady = $iar.AsyncWaitHandle.WaitOne(1000, $false)
  if ($pgReady) { $tcp.EndConnect($iar) }
  $tcp.Close()
} catch { $pgReady = $false }

if (-not $pgReady) {
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    Write-Host "[3/5] 正在通过 Docker 启动本地 PostgreSQL 16 (pnpm db:up)..." -ForegroundColor Yellow
    pnpm db:up
  } else {
    Write-Warning "127.0.0.1:5432 未检测到 PostgreSQL，且未安装 Docker。请先启动 PostgreSQL 并在 .env.local 中配置 DATABASE_URL。"
    exit 1
  }
} else {
  Write-Host "[3/5] PostgreSQL 已就绪。" -ForegroundColor Green
}

# 5. Auto-import offline poetry library if table is empty
if (Test-Path "poetry-library") {
  Write-Host "[4/5] 检查诗词库是否已导入..." -ForegroundColor Yellow
  $needsImport = node -e "
    const pg = require('pg');
    (async () => {
      const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      try {
        const r = await pool.query('SELECT COUNT(*)::int AS c FROM poetry_library');
        console.log(r.rows[0].c > 0 ? 'NO' : 'YES');
      } catch {
        console.log('YES');
      } finally {
        await pool.end();
      }
    })();
  "
  if ($needsImport.Trim() -eq "YES") {
    Write-Host "      正在从本地离线语料 ./poetry-library 导入诗词库（约 15–30 秒）..." -ForegroundColor Yellow
    node scripts/import-poetry-library.mjs ./poetry-library
  } else {
    Write-Host "      诗词库已就绪，跳过导入。" -ForegroundColor Green
  }
}

Write-Host "[5/5] 正在启动诗境服务，启动完成后访问: http://127.0.0.1:3000" -ForegroundColor Cyan
pnpm dev
