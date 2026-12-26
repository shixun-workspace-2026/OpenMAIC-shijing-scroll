import { writeFile } from 'node:fs/promises';
import { getOwnerScopedDocumentStore } from '../lib/server/agent-runtime/owner-scoped-documents';
import { ensureStageFirstFrame } from '../lib/server/stage-first-frame';

async function main() {
  const owner = process.argv[process.argv.indexOf('--owner') + 1];
  const report = process.argv[process.argv.indexOf('--report') + 1];
  if (!process.argv.includes('--owner') || !owner?.startsWith('user:')) {
    throw new Error('Pass --owner user:<id> to repair that account only');
  }
  const store = await getOwnerScopedDocumentStore(owner);
  const stages = await store.listDocuments();
  const results = [];
  for (const stage of stages) {
    try {
      const cover = await ensureStageFirstFrame(stage.id);
      const row = { stageId: stage.id, name: stage.name, cover };
      results.push(row);
      console.log(JSON.stringify(row));
    } catch (error) {
      const row = { stageId: stage.id, name: stage.name, error: String(error) };
      results.push(row);
      console.error(JSON.stringify(row));
    }
  }
  if (process.argv.includes('--report')) await writeFile(report, JSON.stringify(results, null, 2));
  if (results.some((row) => 'error' in row)) process.exitCode = 1;
}
main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
