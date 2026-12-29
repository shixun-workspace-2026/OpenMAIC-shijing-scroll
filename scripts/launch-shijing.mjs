import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectDir = path.resolve(__dirname, '..');
const envLocalPath = path.join(projectDir, '.env.local');
const dbDir = path.join(projectDir, '.local-preview', 'db');
const pgLogPath = path.join(projectDir, '.local-preview', 'postgres.log');
const nextBin = path.join(projectDir, 'node_modules', 'next', 'dist', 'bin', 'next');

function readEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPortOpen(host, port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const done = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function findPostgresExe() {
  const candidates = [
    process.env.SHIJING_POSTGRES_EXE,
    path.join(projectDir, 'runtime', 'postgres', 'bin', 'postgres.exe'),
    path.join(path.dirname(projectDir), 'Shijing', 'runtime', 'postgres', 'bin', 'postgres.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const whereRes = spawnSync('where', ['postgres.exe'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (whereRes.status === 0 && whereRes.stdout) {
    const first = whereRes.stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  }
  return null;
}

function openBrowser(url) {
  try {
    const comspec = process.env.comspec || 'cmd.exe';
    const child = spawn(comspec, ['/d', '/s', '/c', `start "" "${url}"`], {
      windowsVerbatimArguments: true,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {});
    child.unref();
  } catch {
    console.log(`请手动在浏览器中打开：${url}`);
  }
}

function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // ignore
    }
  }
}

async function main() {
  const envFromFile = readEnvFile(envLocalPath);

  let dbHost = '127.0.0.1';
  let dbPort = 55453;
  if (envFromFile.DATABASE_URL) {
    try {
      const parsed = new URL(envFromFile.DATABASE_URL);
      if (parsed.hostname) dbHost = parsed.hostname;
      if (parsed.port) dbPort = Number(parsed.port) || 55453;
    } catch {
      // Keep defaults
    }
  }

  const appHost = '127.0.0.1';
  const appPort = Number(process.env.SHIJING_PORT || 3015);
  const appUrl = `http://${appHost}:${appPort}`;

  process.stdout.write(`\x1b]0;诗境 Shijing (${appUrl})\x07`);
  console.log('==================================================');
  console.log('  诗境 Shijing 本地一键启动器');
  console.log(`  项目目录：${projectDir}`);
  console.log(`  访问地址：${appUrl}`);
  console.log('==================================================\n');

  let postgresExe = null;
  let pgChild = null;
  let pgExited = false;
  let startedPostgres = false;
  let pgLogStream = null;
  let nextChild = null;
  let nextExited = false;
  let shuttingDown = false;

  const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log('\n正在安全停止诗境本地服务...');

    if (nextChild && !nextExited) {
      killProcessTree(nextChild.pid);
    }

    if (startedPostgres && pgChild && !pgExited) {
      const pgCtlExe = postgresExe
        ? path.join(path.dirname(postgresExe), 'pg_ctl.exe')
        : null;
      if (pgCtlExe && fs.existsSync(pgCtlExe)) {
        spawnSync(pgCtlExe, ['-D', dbDir, 'stop', '-m', 'fast', '-t', '5'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      }
      if (!pgExited) {
        killProcessTree(pgChild.pid);
      }
    }

    if (pgLogStream) {
      try {
        pgLogStream.end();
      } catch {
        // ignore
      }
    }

    process.exit(exitCode);
  };

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    process.on(signal, () => shutdown(0));
  }

  // Fast path: if both database and web app are already running, just open the browser
  const dbAlreadyUp = await isPortOpen(dbHost, dbPort);
  const appInitiallyUp = await isPortOpen(appHost, appPort);
  if (dbAlreadyUp && appInitiallyUp) {
    console.log(`[1/2] 本地数据库已在运行 (${dbHost}:${dbPort})`);
    console.log(`[2/2] 诗境服务已在运行，正在为您打开浏览器：${appUrl}`);
    openBrowser(appUrl);
    await sleep(1500);
    process.exit(0);
  }

  // Step 1: Ensure PostgreSQL is running
  if (dbAlreadyUp) {
    console.log(`[1/2] 本地数据库已在运行 (${dbHost}:${dbPort})`);
  } else {
    if (!fs.existsSync(dbDir)) {
      console.error(`[错误] 未找到本地数据库目录：${dbDir}`);
      process.exit(1);
    }

    postgresExe = findPostgresExe();
    if (!postgresExe) {
      console.error('[错误] 未找到 PostgreSQL 可执行文件 (postgres.exe)。');
      console.error('已尝试查找：');
      console.error(`  - ${path.join(projectDir, 'runtime', 'postgres', 'bin', 'postgres.exe')}`);
      console.error(`  - ${path.join(path.dirname(projectDir), 'Shijing', 'runtime', 'postgres', 'bin', 'postgres.exe')}`);
      process.exit(1);
    }

    console.log(`[1/2] 正在启动本地 PostgreSQL 数据库 (${dbHost}:${dbPort})...`);
    const pidFile = path.join(dbDir, 'postmaster.pid');
    if (fs.existsSync(pidFile)) {
      try {
        fs.rmSync(pidFile, { force: true });
      } catch {
        // ignore if locked
      }
    }

    fs.mkdirSync(path.dirname(pgLogPath), { recursive: true });
    let logFlags = 'a';
    try {
      if (fs.existsSync(pgLogPath) && fs.statSync(pgLogPath).size > 2 * 1024 * 1024) {
        logFlags = 'w';
      }
    } catch {
      // ignore
    }
    pgLogStream = fs.createWriteStream(pgLogPath, { flags: logFlags });
    pgLogStream.write(`\n--- Launch at ${new Date().toISOString()} ---\n`);

    const pgRecentLogs = [];
    const recordPgOutput = (chunk) => {
      const text = chunk.toString('utf8');
      if (pgLogStream && !pgLogStream.destroyed) {
        pgLogStream.write(text);
      }
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) {
          pgRecentLogs.push(line);
          if (pgRecentLogs.length > 30) pgRecentLogs.shift();
        }
      }
    };

    pgChild = spawn(postgresExe, ['-D', dbDir, '-h', dbHost, '-p', String(dbPort)], {
      cwd: projectDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    startedPostgres = true;

    pgChild.stdout?.on('data', recordPgOutput);
    pgChild.stderr?.on('data', recordPgOutput);
    pgChild.on('error', (err) => {
      pgExited = true;
      pgRecentLogs.push(err.message);
    });
    pgChild.on('exit', () => {
      pgExited = true;
    });

    const pgIsReadyExe = path.join(path.dirname(postgresExe), 'pg_isready.exe');
    const hasPgIsReady = fs.existsSync(pgIsReadyExe);

    const deadline = Date.now() + 25_000;
    let dbReady = false;
    while (Date.now() < deadline) {
      if (pgExited) break;
      if (await isPortOpen(dbHost, dbPort)) {
        if (!hasPgIsReady) {
          dbReady = true;
          break;
        }
        const check = spawnSync(
          pgIsReadyExe,
          ['-h', dbHost, '-p', String(dbPort), '-q'],
          { windowsHide: true, stdio: 'ignore' },
        );
        if (check.status === 0) {
          dbReady = true;
          break;
        }
      }
      await sleep(300);
    }

    if (!dbReady) {
      console.error('[错误] 本地 PostgreSQL 启动失败。最近日志：');
      for (const line of pgRecentLogs) {
        console.error(`  ${line}`);
      }
      console.error(`完整日志路径：${pgLogPath}`);
      shutdown(1);
      return;
    }

    console.log(`[1/2] 本地数据库已就绪 (${dbHost}:${dbPort})`);
  }

  // Step 2: Check if Shijing web server is already running
  const appAlreadyUp = await isPortOpen(appHost, appPort);
  if (appAlreadyUp) {
    console.log(`[2/2] 诗境前端已在运行，正在为您打开浏览器：${appUrl}`);
    openBrowser(appUrl);
    if (startedPostgres) {
      console.log('提示：此窗口正在托管本地数据库，使用期间请保留；关闭窗口将安全停止数据库。');
      return;
    }
    await sleep(1500);
    process.exit(0);
  }

  if (!fs.existsSync(nextBin)) {
    console.error(`[错误] 未找到 Next.js 依赖：${nextBin}`);
    console.error('请先在项目目录执行 pnpm install 后重试。');
    shutdown(1);
    return;
  }

  console.log(`[2/2] 正在启动诗境前端服务 (${appUrl})...`);
  console.log('提示：使用期间请保留此窗口；关闭本窗口或按 Ctrl+C 将自动安全停止服务。\n');

  const existingNodeOptions = process.env.NODE_OPTIONS || '';
  const nodeOptions = existingNodeOptions.includes('--max-old-space-size')
    ? existingNodeOptions
    : `${existingNodeOptions} --max-old-space-size=8192`.trim();

  nextChild = spawn(
    process.execPath,
    [nextBin, 'dev', '--hostname', appHost, '--port', String(appPort)],
    {
      cwd: projectDir,
      env: {
        ...process.env,
        OPENMAIC_POETRY_HOME: '1',
        NEXT_TELEMETRY_DISABLED: '1',
        NODE_OPTIONS: nodeOptions,
      },
      stdio: 'inherit',
    },
  );

  nextChild.on('error', (err) => {
    nextExited = true;
    console.error(`[错误] 启动 Next.js 失败：${err.message}`);
    shutdown(1);
  });

  nextChild.on('exit', (code) => {
    nextExited = true;
    if (!shuttingDown) {
      shutdown(code ?? 0);
    }
  });

  // Wait for Next.js port to open, then automatically launch default browser
  const readyDeadline = Date.now() + 60_000;
  let browserOpened = false;
  while (Date.now() < readyDeadline && !nextExited && !shuttingDown) {
    if (await isPortOpen(appHost, appPort)) {
      await sleep(400);
      console.log(`\n✓ 诗境已就绪，正在自动打开浏览器：${appUrl}\n`);
      openBrowser(appUrl);
      browserOpened = true;
      break;
    }
    await sleep(400);
  }

  if (!browserOpened && !nextExited && !shuttingDown) {
    console.log(`\n提示：若浏览器未自动弹出，请手动访问：${appUrl}\n`);
  }
}

main().catch((err) => {
  console.error('[错误] 启动器发生异常：', err);
  process.exit(1);
});
