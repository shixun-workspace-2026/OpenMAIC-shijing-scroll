import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { accountRoute, accountTransaction, AccountRequestError } from './shijing-account-route';
import { authDatabase, ownerIdForUser, type Queryable } from './shijing-auth';
import { ensureStudyNoteSchema } from '@/lib/persistence/study-notes';
import {
  notebookSourceSchema,
  notebookSources,
  notebookPlainText,
  notebookMarkdown,
  validateNotebookDocument,
} from '@/lib/poetry/notebook-document';
import type { NotebookDocument, NotebookSource } from '@/lib/poetry/notebook-types';
import { notebookSourceHref } from '@/lib/poetry/notebook-source';
import { normalizePoemNotePart, splitCanonicalPoemVerses } from '@/lib/poetry/poem-note-key';
import { checkNotebookImages } from './notebook-images';

interface Row extends Record<string, unknown> {
  id: string;
  title: string;
  document: NotebookDocument;
  search_text: string;
  revision: number;
  request_hash: string;
  deleted_at: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}
const idSchema = z.string().uuid();
const mutation = z
  .object({
    id: idSchema,
    title: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((s) => !s.includes('\0') && !/[\uD800-\uDFFF]/u.test(s)),
    document: z.unknown(),
    expectedRevision: z.number().int().positive().optional(),
  })
  .strict();
function fail(status: number, message: string): never {
  throw new AccountRequestError(status, message);
}
const summary = (r: Row) => ({
  id: r.id,
  title: r.title,
  preview: r.search_text.slice(0, 180),
  revision: r.revision,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  poemCount: new Set(
    notebookSources(r.document)
      .map((s) => s.poemKey)
      .filter(Boolean),
  ).size,
});
async function sourceAvailable(tx: Queryable, owner: string, s: NotebookSource) {
  if (!s.stageId) return Boolean(s.pageHref && notebookSourceHref(s));
  const live = await tx.query(
    `SELECT m.stage_id FROM stage_meta m JOIN document_stages d ON d.id=m.stage_id WHERE m.owner_id=$1 AND m.stage_id=$2 AND m.deleted_at IS NULL FOR UPDATE OF m`,
    [owner, s.stageId],
  );
  if (!live.rows.length) return false;
  if (s.sceneId) {
    const scene = await tx.query('SELECT id FROM document_scenes WHERE id=$1 AND stage_id=$2', [
      s.sceneId,
      s.stageId,
    ]);
    if (!scene.rows.length) return false;
  }
  return true;
}
async function checkSources(
  tx: Queryable,
  owner: string,
  document: NotebookDocument,
  old?: NotebookDocument,
) {
  const canonical = (s: NotebookSource) => JSON.stringify(notebookSourceSchema.parse(s));
  const prior = new Map((old ? notebookSources(old) : []).map((s) => [s.id, canonical(s)]));
  for (const s of notebookSources(document)) {
    if (prior.get(s.id) === canonical(s)) continue;
    if (!(await sourceAvailable(tx, owner, s)))
      fail(404, '引用的课堂已不可用，请重新选择来源。');
  }
}
async function importLegacy(tx: Queryable, owner: string) {
  const cards = await tx.query<{
    id: string;
    poem_key: string;
    poem_title: string;
    poem_author: string;
    stage_id: string | null;
    verse_key: string | null;
    verse_text: string | null;
    tag: string | null;
    content: string;
  }>(
    `SELECT n.* FROM poetry_study_notes n LEFT JOIN poetry_notebook_imports i ON i.owner_id=n.owner_id AND i.note_id=n.id WHERE n.owner_id=$1 AND i.note_id IS NULL ORDER BY n.created_at,n.id`,
    [owner],
  );
  const groups = new Map<string, typeof cards.rows>();
  for (const n of cards.rows) {
    const g = groups.get(n.poem_key) ?? [];
    g.push(n);
    groups.set(n.poem_key, g);
  }
  for (const group of groups.values()) {
    // Split imports to stay within the same document limits as new notebooks.
    for (let start = 0; start < group.length; start += 15) {
      const batch = group.slice(start, start + 15),
        first = batch[0],
        id = randomUUID();
      const content: NotebookDocument['content'] = [];
      for (const n of batch) {
        if (n.verse_text)
          content.push({
            type: 'excerpt',
            attrs: {
              source: {
                id: randomUUID(),
                kind: 'legacy',
                stageId: n.stage_id,
                sceneId: null,
                poemKey: n.poem_key,
                poemTitle: n.poem_title,
                poemAuthor: n.poem_author,
                verseKey: n.verse_key,
                text: n.verse_text,
                label: '旧版札记引文',
              },
            },
          });
        if (n.tag)
          content.push({
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text:
                  (
                    { insight: '心得', imagery: '意象', question: '疑问', exam: '考点' } as Record<
                      string,
                      string
                    >
                  )[n.tag] ?? n.tag,
                marks: [{ type: 'strong' }],
              },
            ],
          });
        content.push({ type: 'paragraph', content: [{ type: 'text', text: n.content }] });
      }
      const document = validateNotebookDocument({ type: 'doc', content });
      const title = `旧札记·${first.poem_title}`.slice(0, 120);
      await tx.query(
        'INSERT INTO poetry_notebooks(owner_id,id,title,document,search_text,request_hash) VALUES($1,$2,$3,$4,$5,$6)',
        [owner, id, title, JSON.stringify(document), notebookPlainText(document), 'legacy'],
      );
      for (const n of batch)
        await tx.query('INSERT INTO poetry_notebook_imports VALUES($1,$2,$3)', [owner, n.id, id]);
    }
  }
}
async function detail(tx: Queryable, owner: string, row: Row) {
  const availableSourceIds: string[] = [];
  for (const s of notebookSources(row.document)) {
    if (await sourceAvailable(tx, owner, s)) availableSourceIds.push(s.id);
  }
  return { ...summary(row), document: row.document, availableSourceIds };
}
export function handleNotebooks(request: Request) {
  return accountRoute(async () => {
    await ensureStudyNoteSchema(await authDatabase());
    return accountTransaction(request, {}, async (tx, user) => {
      const owner = ownerIdForUser(user.id),
        url = new URL(request.url);
      await importLegacy(tx, owner);
      if (request.method === 'GET') {
        const id = url.searchParams.get('id');
        if (id && !idSchema.safeParse(id).success) fail(400, '札记编号无效。');
        if (url.searchParams.get('view') === 'sources') {
          const key = url.searchParams.get('poemKey');
          const normTitle = normalizePoemNotePart(url.searchParams.get('poemTitle') ?? '');
          const normAuthor = normalizePoemNotePart(url.searchParams.get('poemAuthor') ?? '');
          const matchesSource = (s: NotebookSource): boolean => {
            if (s.poemKey === key) return true;
            // Bridge legacy pre-unification keys (`library:*`, `map:poem:*`) without colliding distinct `poem:v1:*` editions.
            if (!normTitle || !s.poemKey) return false;
            if (!s.poemKey.startsWith('library:') && !s.poemKey.startsWith('map:poem:')) {
              return false;
            }
            const sourceTitle = normalizePoemNotePart(s.poemTitle);
            if (!sourceTitle || sourceTitle !== normTitle) return false;
            const sourceAuthor = normalizePoemNotePart(s.poemAuthor);
            return !normAuthor || !sourceAuthor || sourceAuthor === normAuthor;
          };
          const rows = await tx.query<Row>(
            'SELECT * FROM poetry_notebooks WHERE owner_id=$1 AND deleted_at IS NULL',
            [owner],
          );
          const counts: Record<string, number> = Object.create(null);
          const verseTextCounts: Record<string, number> = Object.create(null);
          let total = 0;
          for (const row of rows.rows)
            for (const s of notebookSources(row.document))
              if (matchesSource(s)) {
                total++;
                if (s.verseKey) counts[s.verseKey] = (counts[s.verseKey] ?? 0) + 1;
                if (s.kind === 'verse' || s.kind === 'legacy') {
                  for (const line of s.text.split(/\r?\n/).filter(Boolean)) {
                    verseTextCounts[line] = (verseTextCounts[line] ?? 0) + 1;
                    const clauses = splitCanonicalPoemVerses([line]);
                    if (clauses.length > 1) {
                      for (const clause of clauses) {
                        verseTextCounts[clause] = (verseTextCounts[clause] ?? 0) + 1;
                      }
                    }
                  }
                }
              }
          return {
            total,
            verseCounts: counts,
            verseTextCounts,
            wholePoemCount: total - Object.values(counts).reduce((a, b) => a + b, 0),
          };
        }
        if (url.searchParams.get('view') === 'export') {
          const rows = await tx.query<Row>(
            `SELECT * FROM poetry_notebooks WHERE owner_id=$1 AND deleted_at IS NULL ${id ? 'AND id=$2' : ''} ORDER BY updated_at DESC,id`,
            id ? [owner, id] : [owner],
          );
          if (id && !rows.rows.length) fail(404, '未找到札记。');
          const escapeTitle = (s: string) =>
            s.replace(/[<>#*_`\[\]\\]/g, '').replace(/[\r\n]/g, ' ');
          const parts: string[] = [];
          for (const r of rows.rows) {
            let md = `# ${escapeTitle(r.title)}\n\n${notebookMarkdown(r.document)}`;
            for (const s of notebookSources(r.document))
              if (await sourceAvailable(tx, owner, s))
                md += `\n[返回来源：${escapeTitle(s.poemTitle)}](${url.origin}${notebookSourceHref(s)!.replace(/\(/g, '%28').replace(/\)/g, '%29')})\n`;
            parts.push(md);
          }
          return new Response(parts.join('\n\n---\n\n'), {
            headers: {
              'content-type': 'text/markdown; charset=utf-8',
              'content-disposition': `attachment; filename="shijing-notebooks.md"`,
            },
          });
        }
        if (id) {
          const r = await tx.query<Row>(
            'SELECT * FROM poetry_notebooks WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL',
            [owner, id],
          );
          if (!r.rows[0]) fail(404, '未找到札记。');
          return { notebook: await detail(tx, owner, r.rows[0]) };
        }
        const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
        const page = Number(url.searchParams.get('page') ?? '1');
        if (!Number.isInteger(page) || page < 1 || page > 10000 || q.includes('\0'))
          fail(400, '搜索或分页参数无效。');
        const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
        const where =
          "owner_id=$1 AND deleted_at IS NULL AND ($2='' OR title ILIKE $3 OR search_text ILIKE $3)";
        const rows = await tx.query<Row>(
          `SELECT * FROM poetry_notebooks WHERE ${where} ORDER BY updated_at DESC,id LIMIT 12 OFFSET $4`,
          [owner, q, like, (page - 1) * 12],
        );
        const count = await tx.query<{ total: string }>(
          `SELECT count(*)::text total FROM poetry_notebooks WHERE ${where}`,
          [owner, q, like],
        );
        return {
          notebooks: rows.rows.map(summary),
          total: Number(count.rows[0].total),
          page,
          pageSize: 12,
        };
      }
      const raw = await request.json().catch(() => fail(400, '提交内容无效。'));
      if (request.method === 'DELETE') {
        const parsed = z
          .object({ id: idSchema, expectedRevision: z.number().int().positive() })
          .strict()
          .safeParse(raw);
        if (!parsed.success) fail(400, '删除参数无效。');
        const b = parsed.data;
        const row = (
          await tx.query<Row>(
            'SELECT * FROM poetry_notebooks WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL',
            [owner, b.id],
          )
        ).rows[0];
        if (!row) fail(404, '未找到札记。');
        if (row.revision !== b.expectedRevision)
          fail(409, '札记已在别处更新，请重新打开后再删除。');
        await tx.query('UPDATE poetry_notebooks SET deleted_at=now() WHERE owner_id=$1 AND id=$2', [
          owner,
          b.id,
        ]);
        return { deleted: true };
      }
      const parsed = mutation.safeParse(raw);
      if (!parsed.success) fail(400, '札记标题或参数无效。');
      const b = parsed.data;
      let document: NotebookDocument;
      try {
        document = validateNotebookDocument(b.document);
      } catch {
        fail(400, '笔记内容无效或过长，请检查后重试。');
      }
      const hash = createHash('sha256')
        .update(JSON.stringify({ title: b.title, document }))
        .digest('hex');
      const existing = (
        await tx.query<Row>('SELECT * FROM poetry_notebooks WHERE owner_id=$1 AND id=$2', [
          owner,
          b.id,
        ])
      ).rows[0];
      if (request.method === 'POST') {
        if (existing) {
          if (!existing.deleted_at && existing.request_hash === hash)
            return { notebook: await detail(tx, owner, existing) };
          fail(409, '该札记已经存在，请重新打开。');
        }
        await checkSources(tx, owner, document);
        await checkNotebookImages(tx, owner, b.id, document);
        const r = await tx.query<Row>(
          'INSERT INTO poetry_notebooks(owner_id,id,title,document,search_text,request_hash) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
          [
            owner,
            b.id,
            b.title,
            JSON.stringify(document),
            `${notebookPlainText(document)}\n${notebookSources(document)
              .map((s) => `${s.poemTitle} ${s.poemAuthor}`)
              .join('\n')}`,
            hash,
          ],
        );
        return { notebook: await detail(tx, owner, r.rows[0]) };
      }
      if (request.method !== 'PATCH') fail(405, '不支持的操作。');
      if (!existing || existing.deleted_at) fail(404, '未找到札记。');
      if (existing.revision !== b.expectedRevision)
        fail(409, '札记已在别处更新。你的修改仍保留在本地，请重新打开核对。');
      await checkSources(tx, owner, document, existing.document);
      await checkNotebookImages(tx, owner, b.id, document);
      const r = await tx.query<Row>(
        'UPDATE poetry_notebooks SET title=$3,document=$4,search_text=$5,revision=revision+1,updated_at=now() WHERE owner_id=$1 AND id=$2 RETURNING *',
        [
          owner,
          b.id,
          b.title,
          JSON.stringify(document),
          `${notebookPlainText(document)}\n${notebookSources(document)
            .map((s) => `${s.poemTitle} ${s.poemAuthor}`)
            .join('\n')}`,
        ],
      );
      return { notebook: await detail(tx, owner, r.rows[0]) };
    });
  });
}
