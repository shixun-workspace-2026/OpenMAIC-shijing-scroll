// Local maintenance runner: Vite resolves the same import-only workspace packages as Next.
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const vitePath = require.resolve('vite', {
  paths: [path.dirname(require.resolve('vitest/package.json'))],
});
const { createServer } = await import(pathToFileURL(vitePath).href);
const server = await createServer({
  configFile: false,
  resolve: { alias: { '@': process.cwd() } },
  server: { middlewareMode: true },
});
try {
  await server.ssrLoadModule('/scripts/repair-stage-covers.ts');
} catch (error) {
  console.error(error);
  await server.close();
  process.exit(1);
}
