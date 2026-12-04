import { z } from 'zod';
import { ensureStudyNoteSchema } from '@/lib/persistence/study-notes';
import type { StudyNote, StudyNoteGroup, StudyNoteTag } from '@/lib/poetry/study-note-types';
import { STUDY_NOTE_TAGS } from '@/lib/poetry/study-note-types';
import { authDatabase, ownerIdForUser, type Queryable } from './shijing-auth';
import { accountRoute, accountTransaction, AccountRequestError } from './shijing-account-route';
import { noteHash, studyPoemContext } from './study-note-context';

const text = z
  .string()
  .trim()
  .min(1, '请写下札记正文。')
  .max(5000, '札记最多 5000 字。')
  .refine(
    (v) => !v.includes('\0') && !/[\uD800-\uDFFF]/u.test(v),
    '正文包含无效字符，请删除后重试。',
  );
const safeText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !v.includes('\0') && !/[\uD800-\uDFFF]/u.test(v), '参数无效。');
const tag = z.enum(['insight', 'imagery', 'question', 'exam']).nullable();
const id = z.string().uuid();
const postSchema = z
  .object({
    id,
    stageId: safeText(256).min(1),
    contextHash: safeText(128),
    verseIndex: z.number().int().nonnegative().nullable(),
    tag,
    content: text,
  })
  .strict();
const deleteSchema = z.object({ id, expectedRevision: z.number().int().positive() }).strict();
const patchSchema = deleteSchema.extend({ content: text, tag }).strict();
const querySchema = z.object({
  view: z.enum(['groups', 'notes', 'summary']).default('groups'),
  q: safeText(100).default(''),
  tag: z.enum(['insight', 'imagery', 'question', 'exam', 'untagged']).optional(),
  poemKey: safeText(300).optional(),
  verseKey: safeText(200).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(12),
});
type Row = Record<string, unknown>;
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const p = schema.safeParse(input);
  if (!p.success) throw new AccountRequestError(400, p.error.issues[0]?.message ?? '输入无效。');
  return p.data;
}
const iso = (v: unknown) => new Date(v as Date | string).toISOString();
function note(r: Row): StudyNote {
  return {
    id: String(r.id),
    poemKey: String(r.poem_key),
    stageId: r.stage_id ? String(r.stage_id) : null,
    poemTitle: String(r.poem_title),
    poemAuthor: String(r.poem_author),
    verseKey: r.verse_key as string | null,
    verseIndex: r.verse_index === null ? null : Number(r.verse_index),
    verseText: r.verse_text as string | null,
    tag: r.tag as StudyNoteTag | null,
    content: String(r.content),
    revision: Number(r.revision),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}
async function run(request: Request, body: (tx: Queryable, owner: string) => Promise<unknown>) {
  return accountRoute(async () => {
    await ensureStudyNoteSchema(await authDatabase());
    return accountTransaction(request, {}, (tx, user) => body(tx, ownerIdForUser(user.id)));
  });
}
export async function handleStudyNoteContext(request: Request) {
  return run(request, async (tx, owner) => ({
    context: await studyPoemContext(
      tx,
      owner,
      parse(safeText(256).min(1), new URL(request.url).searchParams.get('stageId')),
    ),
  }));
}
const searchable = `(n.poem_title ILIKE $2 ESCAPE '\\' OR n.poem_author ILIKE $2 ESCAPE '\\' OR n.verse_text ILIKE $2 ESCAPE '\\' OR n.content ILIKE $2 ESCAPE '\\')`;
const filter = `n.owner_id=$1 AND ${searchable} AND ($3::text IS NULL OR ($3='untagged' AND n.tag IS NULL) OR n.tag=$3)
 AND ($4::text IS NULL OR n.poem_key=$4) AND ($5::text IS NULL OR n.verse_key=$5)`;

export async function handleStudyNotes(request: Request) {
  return run(request, async (tx, owner) => {
    if (request.method === 'GET') {
      const p = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
      if (p.view === 'summary') {
        const rows = await tx.query<Row>(
          `SELECT verse_key,count(*)::int AS count FROM poetry_study_notes WHERE owner_id=$1 AND ($2::text IS NULL OR poem_key=$2) GROUP BY verse_key`,
          [owner, p.poemKey ?? null],
        );
        const verseCounts: Record<string, number> = {};
        let total = 0,
          wholePoemCount = 0;
        for (const r of rows.rows) {
          const c = Number(r.count);
          total += c;
          if (r.verse_key === null) wholePoemCount = c;
          else verseCounts[String(r.verse_key)] = c;
        }
        return { total, wholePoemCount, verseCounts };
      }
      const args = [
        owner,
        `%${p.q.replace(/[\\%_]/g, '\\$&')}%`,
        p.tag ?? null,
        p.poemKey ?? null,
        p.verseKey ?? null,
      ];
      if (p.view === 'notes') {
        const count = await tx.query<Row>(
          `SELECT count(*)::int AS total FROM poetry_study_notes n WHERE ${filter}`,
          args,
        );
        const rows = await tx.query<Row>(
          `SELECT n.* FROM poetry_study_notes n WHERE ${filter} ORDER BY n.updated_at DESC,n.id DESC LIMIT $6 OFFSET $7`,
          [...args, p.pageSize, (p.page - 1) * p.pageSize],
        );
        return {
          notes: rows.rows.map(note),
          total: Number(count.rows[0].total),
          page: p.page,
          pageSize: p.pageSize,
        };
      }
      const count = await tx.query<Row>(
        `SELECT count(DISTINCT n.poem_key)::int AS total FROM poetry_study_notes n WHERE ${filter}`,
        args,
      );
      const rows = await tx.query<Row>(
        `SELECT n.poem_key,min(n.poem_title) AS poem_title,min(n.poem_author) AS poem_author,
        max(n.updated_at) AS updated_at,count(*)::int AS matched_count
        FROM poetry_study_notes n WHERE ${filter} GROUP BY n.poem_key ORDER BY max(n.updated_at) DESC,n.poem_key LIMIT $6 OFFSET $7`,
        [...args, p.pageSize, (p.page - 1) * p.pageSize],
      );
      const groups: StudyNoteGroup[] = [];
      for (const r of rows.rows) {
        const all = await tx.query<Row>(
          `SELECT count(*)::int AS total,min(verse_text) AS first_verse FROM poetry_study_notes WHERE owner_id=$1 AND poem_key=$2`,
          [owner, r.poem_key],
        );
        const linked = await tx.query<Row>(
          `SELECT n.stage_id FROM poetry_study_notes n JOIN stage_meta m ON m.stage_id=n.stage_id
          JOIN document_stages d ON d.id=m.stage_id WHERE n.owner_id=$1 AND n.poem_key=$2 AND m.owner_id=$1 AND m.deleted_at IS NULL ORDER BY n.updated_at DESC,n.id DESC LIMIT 1`,
          [owner, r.poem_key],
        );
        // A second course may share the poem even if all notes originated in a deleted one.
        const alternate = linked.rows.length
          ? linked
          : await tx.query<Row>(
              `SELECT c.stage_id FROM poetry_study_note_contexts c JOIN stage_meta m ON m.stage_id=c.stage_id JOIN document_stages d ON d.id=m.stage_id
          WHERE c.owner_id=$1 AND c.poem_key=$2 AND m.owner_id=$1 AND m.deleted_at IS NULL ORDER BY c.created_at DESC,c.stage_id LIMIT 1`,
              [owner, r.poem_key],
            );
        groups.push({
          poemKey: String(r.poem_key),
          poemTitle: String(r.poem_title),
          poemAuthor: String(r.poem_author),
          firstVerse: String(all.rows[0].first_verse ?? ''),
          stageId: alternate.rows[0]?.stage_id ? String(alternate.rows[0].stage_id) : null,
          total: Number(all.rows[0].total),
          matchedCount: Number(r.matched_count),
          updatedAt: iso(r.updated_at),
        });
      }
      return { groups, total: Number(count.rows[0].total), page: p.page, pageSize: p.pageSize };
    }
    const input = await request.json().catch(() => null);
    if (request.method === 'POST') {
      const p = parse(postSchema, input);
      const hash = noteHash(p);
      const existing = await tx.query<Row>(
        'SELECT * FROM poetry_study_notes WHERE owner_id=$1 AND id=$2',
        [owner, p.id],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_hash !== hash)
          throw new AccountRequestError(409, '这次保存与之前内容不同，请查看已保存札记后再编辑。');
        return { note: note(existing.rows[0]) };
      }
      const c = await studyPoemContext(tx, owner, p.stageId);
      if (c.contextHash !== p.contextHash)
        throw new AccountRequestError(409, '诗篇信息已更新，请重新载入后确认引文。');
      const verse = p.verseIndex === null ? null : c.verses[p.verseIndex];
      if (p.verseIndex !== null && !verse)
        throw new AccountRequestError(400, '引文无效，请重新选择原诗句。');
      const rows = await tx.query<Row>(
        `INSERT INTO poetry_study_notes(owner_id,id,poem_key,stage_id,poem_title,poem_author,verse_key,verse_index,verse_text,tag,content,request_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          owner,
          p.id,
          c.poemKey,
          p.stageId,
          c.title,
          c.author,
          verse?.key ?? null,
          verse?.index ?? null,
          verse?.text ?? null,
          p.tag,
          p.content,
          hash,
        ],
      );
      return { note: note(rows.rows[0]) };
    }
    if (request.method === 'PATCH' || request.method === 'DELETE') {
      const p = parse(request.method === 'PATCH' ? patchSchema : deleteSchema, input);
      const found = await tx.query<Row>(
        'SELECT * FROM poetry_study_notes WHERE owner_id=$1 AND id=$2 FOR UPDATE',
        [owner, p.id],
      );
      if (!found.rows[0]) throw new AccountRequestError(404, '札记不存在，或已被删除。');
      if (Number(found.rows[0].revision) !== p.expectedRevision)
        throw new AccountRequestError(409, '这条札记已在别处修改，请保留当前文字并重新载入。');
      if (request.method === 'DELETE') {
        await tx.query('DELETE FROM poetry_study_notes WHERE owner_id=$1 AND id=$2', [owner, p.id]);
        return { deleted: true };
      }
      const patch = parse(patchSchema, input);
      const rows = await tx.query<Row>(
        'UPDATE poetry_study_notes SET content=$3,tag=$4,revision=revision+1,updated_at=clock_timestamp() WHERE owner_id=$1 AND id=$2 RETURNING *',
        [owner, p.id, patch.content, patch.tag],
      );
      return { note: note(rows.rows[0]) };
    }
    throw new AccountRequestError(405, '不支持此操作。');
  });
}
const escapeMarkdown = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]{}()#!|])/g, '\\$1');
export async function handleStudyNoteExport(request: Request) {
  return run(request, async (tx, owner) => {
    const key = parse(
      safeText(300).optional(),
      new URL(request.url).searchParams.get('poemKey') ?? undefined,
    );
    const out = ['# 我的读书札记', ''];
    let group = '';
    let offset = 0;
    // Account transaction holds the actor row, serializing this snapshot with all note writers.
    for (;;) {
      const rows = await tx.query<Row>(
        `SELECT * FROM poetry_study_notes WHERE owner_id=$1 AND ($2::text IS NULL OR poem_key=$2)
        ORDER BY poem_title,poem_author,poem_key,created_at,id LIMIT 200 OFFSET $3`,
        [owner, key ?? null, offset],
      );
      for (const r of rows.rows) {
        const n = note(r);
        if (group !== n.poemKey) {
          group = n.poemKey;
          out.push(`## ${escapeMarkdown(n.poemTitle)} · ${escapeMarkdown(n.poemAuthor)}`, '');
          const source = await tx.query<Row>(
            `SELECT c.stage_id FROM poetry_study_note_contexts c
            JOIN stage_meta m ON m.stage_id=c.stage_id JOIN document_stages d ON d.id=m.stage_id
            WHERE c.owner_id=$1 AND c.poem_key=$2 AND m.owner_id=$1 AND m.deleted_at IS NULL
            ORDER BY c.created_at DESC,c.stage_id LIMIT 1`,
            [owner, n.poemKey],
          );
          if (source.rows[0])
            out.push(
              `[回到课堂](/classroom/${encodeURIComponent(String(source.rows[0].stage_id))})`,
              '',
            );
        }
        out.push(
          `### ${n.tag ? STUDY_NOTE_TAGS[n.tag] : '未分类'} · ${new Date(n.createdAt).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })}`,
          '',
        );
        if (n.verseText)
          out.push(...n.verseText.split(/\r?\n/).map((s) => `> ${escapeMarkdown(s)}`), '');
        out.push(escapeMarkdown(n.content), '');
      }
      if (rows.rows.length < 200) break;
      offset += 200;
    }
    return new Response(out.join('\n'), {
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': `attachment; filename="shijing-study-notes.md"; filename*=UTF-8''${encodeURIComponent('诗境-读书札记.md')}`,
        'x-content-type-options': 'nosniff',
      },
    });
  });
}
