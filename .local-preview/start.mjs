
import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';


const path = resolve(import.meta.dirname, '..');
const port = Number(process.env.SHIJING_WEB_PORT || '3012');
const dbPort = Number(process.env.SHIJING_DB_PORT || '55435');
const dbDir = join(import.meta.dirname, 'data');
const dbPassPath = join(import.meta.dirname, 'db-key');
const password = existsSync(dbPassPath) ? readFileSync(dbPassPath, 'utf8') : randomBytes(24).toString('hex');
if (!existsSync(dbPassPath)) writeFileSync(dbPassPath, password, { mode: 0o600 });
const db = new EmbeddedPostgres({
  databaseDir: dbDir, user: 'shijing', password, port: dbPort, persistent: true,
  authMethod: 'scram-sha-256', initdbFlags: ['--locale=C','--encoding=UTF8'],
  postgresFlags: ['-h','127.0.0.1'],
  onLog: (entry) => process.stdout.write(String(entry)),
  onError: (entry) => console.error(entry),
});
const connection = 'postgresql://shijing:' + password + '@127.0.0.1:' + dbPort + '/postgres';
const env = { ...process.env, DATABASE_URL: connection, OPENMAIC_POETRY_HOME: '1', NEXT_TELEMETRY_DISABLED: '1' };
function run(program, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd: path, env, stdio: 'inherit', windowsHide: true });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error('Setup command exited ' + code)));
  });
}
let server;
let stopped = false;
let startedDb = false;
async function stop() {
  if (stopped) return;
  stopped = true;
  if (server && !server.killed) server.kill();
  if (startedDb) await db.stop().catch(() => {});
}
for (const event of ['SIGINT','SIGTERM','SIGBREAK']) process.once(event, () => void stop());
try {
  if (!existsSync(join(dbDir, 'PG_VERSION'))) await db.initialise();
  const pidFile = join(dbDir, 'postmaster.pid');
  let dbAlreadyRunning = false;
  if (existsSync(pidFile)) {
    const pid = Number(readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]?.trim());
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); dbAlreadyRunning = true; } catch {}
    }
    if (!dbAlreadyRunning) unlinkSync(pidFile);
  }
  if (!dbAlreadyRunning) {
    await db.start();
    startedDb = true;
  } else {
    console.log('Reusing running Poetry database on 127.0.0.1:' + dbPort);
  }
  console.log('Poetry database: 127.0.0.1:' + dbPort);
  await run(process.execPath, ['scripts/sync-interactive-assets.mjs']);
  await run(process.execPath, ['scripts/prepare-code-editor.mjs']);
  await run(process.execPath, ['scripts/build-standalone-player.mjs']);
  const client = db.getPgClient('postgres');
  await client.connect();
  const { rows: [tables] } = await client.query(
    "SELECT to_regclass('public.poetry_library') AS library, to_regclass('public.poetry_authors') AS authors",
  );
  await client.end();
  let hasPoems = false;
  if (tables.library) {
    const reader = db.getPgClient('postgres');
    await reader.connect();
    try { hasPoems = (await reader.query('SELECT EXISTS (SELECT 1 FROM poetry_library) AS present')).rows[0].present; }
    finally { await reader.end(); }
  }
  const prepareLibrary = async () => {
    if (!hasPoems) await run(process.execPath, ['scripts/import-poetry-library.mjs', './poetry-library']);
    if (!tables.authors) await run(process.execPath, ['scripts/import-poetry-authors.mjs', './poetry-library']);
  };
  void prepareLibrary().catch((error) => console.error('Poetry library import:', error.message));
  server = spawn(process.execPath, [join(path,'node_modules','next','dist','bin','next'), 'dev', '--hostname','127.0.0.1','--port',String(port)], { cwd:path, env, stdio:'inherit', windowsHide:true });
  console.log('Shijing Scroll starting at http://127.0.0.1:' + port + ' (first compile may take ~20-40s)...');
  await new Promise((resolve,reject) => { server.on('error',reject); server.on('exit', (code) => code ? reject(new Error('Next dev exited ' + code)) : resolve()); });
} catch (error) {
  console.error('Failed to start Shijing Scroll:', error);
  process.exitCode = 1;
} finally { await stop(); }
