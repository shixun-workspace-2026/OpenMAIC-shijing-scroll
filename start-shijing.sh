#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "=============================================="
echo "  诗境 (Shijing) · 一键环境初始化与启动脚本"
echo "=============================================="

if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node.js，请先安装 Node.js >= 22.19.0" >&2
  exit 1
fi
if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@10.28.0 --activate
fi

if [ ! -d "node_modules" ]; then
  echo "[1/4] 首次运行，正在安装依赖并编译内部包 (pnpm install)..."
  pnpm install
fi

set -a
[ -f ".env.local" ] && source .env.local
set +a

if command -v docker >/dev/null 2>&1; then
  echo "[2/4] 确保 PostgreSQL 16 已启动 (pnpm db:up)..."
  pnpm db:up
fi

if [ -d "poetry-library" ]; then
  echo "[3/4] 检查离线诗词库..."
  NEEDS_IMPORT=$(node -e "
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
  ")
  if [ "$NEEDS_IMPORT" = "YES" ]; then
    echo "      正在导入本地离线诗词库 ./poetry-library ..."
    node scripts/import-poetry-library.mjs ./poetry-library
  fi
fi

echo "[4/4] 正在启动诗境服务，请打开浏览器访问: http://127.0.0.1:3000"
pnpm dev
