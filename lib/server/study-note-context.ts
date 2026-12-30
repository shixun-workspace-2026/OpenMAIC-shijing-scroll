import { createHash } from 'node:crypto';
import type { Queryable } from './shijing-auth';
import { AccountRequestError } from './shijing-account-route';
import { customPoemFromInput, findPoem } from '@/lib/poetry/catalog';
import { canonicalPoemNoteKey, normalizePoemNotePart } from '@/lib/poetry/poem-note-key';
import type { StudyPoemContext } from '@/lib/poetry/study-note-types';

export const noteHash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normal = normalizePoemNotePart;
type Row = Record<string, unknown>;
const json = (v: unknown): Row => (typeof v === 'string' ? JSON.parse(v) : ((v as Row) ?? {}));

/** Resolve once from persisted source, never from a title search or model output. */
export async function studyPoemContext(
  tx: Queryable,
  owner: string,
  stageId: string,
): Promise<StudyPoemContext> {
  const stage = await tx.query<Row>(
    `SELECT d.name FROM stage_meta m JOIN document_stages d ON d.id=m.stage_id
    WHERE m.stage_id=$1 AND m.owner_id=$2 AND m.deleted_at IS NULL FOR UPDATE OF m`,
    [stageId, owner],
  );
  if (!stage.rows[0]) throw new AccountRequestError(404, '课堂不存在，或尚未收入当前账号。');
  const saved = await tx.query<Row>(
    'SELECT * FROM poetry_study_note_contexts WHERE owner_id=$1 AND stage_id=$2',
    [owner, stageId],
  );
  const toContext = (r: Row): StudyPoemContext => ({
    stageId,
    poemKey: String(r.poem_key),
    title: String(r.poem_title),
    author: String(r.poem_author),
    contextHash: String(r.context_hash),
    sourceKind: r.source_kind as StudyPoemContext['sourceKind'],
    verses: (typeof r.verses === 'string'
      ? JSON.parse(r.verses)
      : r.verses) as StudyPoemContext['verses'],
  });
  if (saved.rows[0]) return toContext(saved.rows[0]);
  const tables = await tx.query<Row>("SELECT to_regclass('generation_runs') AS runs");
  const runs = tables.rows[0]?.runs
    ? await tx.query<Row>(
        `SELECT input FROM generation_runs WHERE owner_id=$1 AND stage_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,
        [owner, stageId],
      )
    : { rows: [] };
  const input = json(runs.rows[0]?.input);
  let title = String(stage.rows[0].name || '未题名诗词');
  let author = '';
  let lines: string[] = [];
  let sourceKind: StudyPoemContext['sourceKind'] = 'legacy';
  if (input.customPoem) {
    try {
      const poem = customPoemFromInput(input.customPoem);
      title = poem.title;
      author = poem.author;
      lines = [...poem.verses];
      sourceKind = 'generation';
    } catch {
      /* Malformed historic source stays classroom-scoped. */
    }
  } else {
    const poem = findPoem(input.poemId);
    if (poem) {
      title = poem.title;
      author = poem.author;
      lines = [...poem.verses];
      sourceKind = 'generation';
    }
  }
  if (sourceKind === 'legacy') {
    const outlines = await tx.query<Row>('SELECT data FROM document_outlines WHERE stage_id=$1', [
      stageId,
    ]);
    const plan = json(json(outlines.rows[0]?.data).poetryPlan);
    // A plan's stable curated identity is trustworthy; generic custom-poem is not.
    const poem = findPoem(plan.poemId);
    if (
      poem &&
      Array.isArray(plan.verses) &&
      plan.verses.every((v) => typeof v?.text === 'string')
    ) {
      title = poem.title;
      author = poem.author;
      lines = plan.verses.map((v) => v.text as string);
      sourceKind = 'plan';
    }
  }
  const poemKey =
    sourceKind === 'legacy'
      ? `legacy-stage:v1:${stageId}`
      : canonicalPoemNoteKey({ title, author, verses: lines });
  const verses = lines.map((text, index) => ({
    index,
    text,
    key: `verse:v1:${index}:${noteHash(normal(text)).slice(0, 16)}`,
  }));
  const contextHash = noteHash([poemKey, verses]);
  const result = await tx.query<Row>(
    `INSERT INTO poetry_study_note_contexts(owner_id,stage_id,poem_key,poem_title,poem_author,verses,context_hash,source_kind)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(owner_id,stage_id) DO UPDATE SET stage_id=EXCLUDED.stage_id RETURNING *`,
    [owner, stageId, poemKey, title, author, JSON.stringify(verses), contextHash, sourceKind],
  );
  return toContext(result.rows[0]);
}
