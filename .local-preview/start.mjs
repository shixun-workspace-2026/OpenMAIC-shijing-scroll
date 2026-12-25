import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Keep the legacy preview command on the same local database as the main launcher.
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const startupScript = fileURLToPath(new URL('../scripts/start-shijing-local.ps1', import.meta.url));
if (process.env.SHIJING_DB_PORT && process.env.SHIJING_DB_PORT !== '55433') {
  console.log('Using the existing local database on port 55433. SHIJING_DB_PORT is ignored.');
}
const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', startupScript], {
  cwd: projectRoot,
  env: process.env,
  stdio: 'inherit',
  windowsHide: true,
});
child.on('error', (error) => {
  console.error('Unable to start Shijing:', error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.once(signal, () => { if (!child.killed) child.kill(); });
}
