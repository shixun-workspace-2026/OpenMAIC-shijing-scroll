import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: state.db,
    withTransaction: (body: (tx: unknown) => Promise<unknown>) => state.db.transaction(body),
  }),
}));
import { registerShijingUser } from '@/lib/server/shijing-auth';
import {
  handleStudyNotes,
  handleStudyNoteContext,
  handleStudyNoteExport,
} from '@/lib/server/study-notes';

let a: string, b: string, owner: string;
const request = (path = '', method = 'GET', body?: unknown, cookie = a) =>
  new Request(`http://localhost/api/poetry/notes${path}`, {
    method,
    headers: { cookie, origin: 'http://localhost', 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
async function context(stage = 'poem-a', cookie = a) {
  const res = await handleStudyNoteContext(request(`?stageId=${stage}`, 'GET', undefined, cookie));
  expect(res.status).toBe(200);
  return (await res.json()).context;
}
async function create(
  content = '读到这里，想起故乡。',
  verseIndex: number | null = 0,
  tag: string | null = 'insight',
) {
  const c = await context();
  const body = {
    id: randomUUID(),
    stageId: c.stageId,
    contextHash: c.contextHash,
    verseIndex,
    tag,
    content,
  };
  const response = await handleStudyNotes(request('', 'POST', body));
  expect(response.status).toBe(200);
  return { body, note: (await response.json()).note };
}
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://study-notes-test');
  state.db = new PGlite();
  const first = await registerShijingUser({ username: 'note-a', password: 'secret-a' });
  const second = await registerShijingUser({ username: 'note-b', password: 'secret-b' });
  owner = `user:${first.user.id}`;
  a = first.setCookie.split(';')[0];
  b = second.setCookie.split(';')[0];
  await state.db.exec(`CREATE TABLE document_stages(id TEXT PRIMARY KEY, name TEXT, data JSONB);
    CREATE TABLE stage_meta(stage_id TEXT PRIMARY KEY, owner_id TEXT, deleted_at TIMESTAMPTZ);
    CREATE TABLE document_outlines(stage_id TEXT PRIMARY KEY, data JSONB);
    CREATE TABLE generation_runs(id TEXT PRIMARY KEY, owner_id TEXT, stage_id TEXT, input JSONB, created_at TIMESTAMPTZ DEFAULT now());`);
  for (const id of ['poem-a', 'poem-same', 'poem-variant', 'legacy']) {
    await state.db.query('INSERT INTO document_stages VALUES ($1,$2,$3)', [
      id,
      '《静夜思》课堂',
      '{}',
    ]);
    await state.db.query('INSERT INTO stage_meta VALUES ($1,$2,NULL)', [id, owner]);
    await state.db.query('INSERT INTO document_outlines VALUES ($1,$2)', [id, '{}']);
    if (id !== 'legacy')
      await state.db.query(
        'INSERT INTO generation_runs(id,owner_id,stage_id,input) VALUES($1,$2,$3,$4)',
        [
          id,
          owner,
          id,
          JSON.stringify({
            customPoem: {
              title: '静夜思',
              author: '李白',
              text:
                id === 'poem-variant'
                  ? '床前看月光，疑是地上霜。'
                  : '床前明月光，疑是地上霜。举头望明月，低头思故乡。',
            },
          }),
        ],
      );
  }
});
afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});

describe('private study notes', () => {
  it('requires a valid signed in account and refuses another account classroom', async () => {
    expect((await handleStudyNotes(request('', 'GET', undefined, ''))).status).toBe(401);
    expect(
      (await handleStudyNoteContext(request('?stageId=poem-a', 'GET', undefined, b))).status,
    ).toBe(404);
  });
  it('shares exact source poem across classrooms but separates different versions', async () => {
    const c = await context();
    expect((await context('poem-same')).poemKey).toBe(c.poemKey);
    expect((await context('poem-variant')).poemKey).not.toBe(c.poemKey);
    expect((await context('legacy')).sourceKind).toBe('legacy');
  });
  it('preserves source binding when generation records disappear or classroom is renamed', async () => {
    const c = await context('poem-same');
    await state.db.query('DELETE FROM generation_runs WHERE id=$1', ['poem-same']);
    await state.db.query('UPDATE document_stages SET name=$1 WHERE id=$2', [
      '我的课程',
      'poem-same',
    ]);
    expect(await context('poem-same')).toEqual(c);
  });
  it('saves quote snapshots and retries without duplicates; rejects changed retry body', async () => {
    const { body, note } = await create();
    expect(note.verseText).toBe('床前明月光，');
    expect(note.revision).toBe(1);
    const repeated = await handleStudyNotes(request('', 'POST', body));
    expect((await repeated.json()).note.id).toBe(note.id);
    expect(
      (await handleStudyNotes(request('', 'POST', { ...body, content: 'changed' }))).status,
    ).toBe(409);
    expect(
      (await handleStudyNotes(request('', 'POST', { ...body, id: randomUUID(), ownerId: owner })))
        .status,
    ).toBe(400);
  });
  it('isolates list/update/delete and uses revision conflict checks', async () => {
    const { note } = await create('一个独立的记录');
    const patch = { id: note.id, expectedRevision: 1, content: '修改后的理解', tag: 'question' };
    expect((await handleStudyNotes(request('', 'PATCH', patch, b))).status).toBe(404);
    const updated = await handleStudyNotes(request('', 'PATCH', patch));
    expect((await updated.json()).note.revision).toBe(2);
    expect((await handleStudyNotes(request('', 'PATCH', patch))).status).toBe(409);
    expect(
      (await handleStudyNotes(request('', 'DELETE', { id: note.id, expectedRevision: 1 }))).status,
    ).toBe(409);
    expect(
      (await handleStudyNotes(request('', 'DELETE', { id: note.id, expectedRevision: 2 }))).status,
    ).toBe(200);
    expect(
      (await handleStudyNotes(request('?view=summary', 'GET', undefined, b)).then((r) => r.json()))
        .total,
    ).toBe(0);
  });
  it('validates body, quote indices, stale context and foreign origin', async () => {
    const { body } = await create();
    for (const input of [
      { ...body, id: randomUUID(), content: '   ' },
      { ...body, id: randomUUID(), content: 'x'.repeat(5001) },
      { ...body, id: randomUUID(), tag: 'unknown' },
      { ...body, id: randomUUID(), verseIndex: 999 },
    ]) {
      expect((await handleStudyNotes(request('', 'POST', input))).status).toBe(400);
    }
    expect(
      (
        await handleStudyNotes(
          request('', 'POST', { ...body, id: randomUUID(), contextHash: 'stale' }),
        )
      ).status,
    ).toBe(409);
    const foreign = request('', 'POST', body);
    foreign.headers.set('origin', 'http://evil.test');
    expect((await handleStudyNotes(foreign)).status).toBe(403);
  });
  it('returns complete verse counts independently of pagination and literal keyword filters', async () => {
    await create('独特关键词100%_下划线', 1, 'imagery');
    const c = await context();
    const list = await handleStudyNotes(
      request(`?view=notes&poemKey=${c.poemKey}&pageSize=1`),
    ).then((r) => r.json());
    expect(list.notes).toHaveLength(1);
    expect(list.total).toBeGreaterThan(1);
    const summary = await handleStudyNotes(request(`?view=summary&poemKey=${c.poemKey}`)).then(
      (r) => r.json(),
    );
    expect(summary.verseCounts[c.verses[1].key]).toBe(1);
    const groups = await handleStudyNotes(request('?view=groups&q=100%25_&tag=imagery')).then((r) =>
      r.json(),
    );
    expect(groups.groups[0].matchedCount).toBe(1);
    expect(groups.groups[0].total).toBeGreaterThan(1);
  });
  it('exports all pages and escapes active markup', async () => {
    await create('<script>alert(1)</script> [link](javascript:bad)', null, null);
    const response = await handleStudyNoteExport(request('/export?pageSize=1'));
    expect(response.headers.get('content-disposition')).toContain('attachment');
    const markdown = await response.text();
    expect(markdown).toContain('我的读书札记');
    expect(markdown).toContain('独特关键词100%');
    expect(markdown).not.toContain('<script>');
  });
  it('keeps repeated source lines independently addressable and refuses revoked sessions', async () => {
    await state.db.query('INSERT INTO document_stages VALUES ($1,$2,$3)', [
      'repeated',
      '叠句',
      '{}',
    ]);
    await state.db.query('INSERT INTO stage_meta VALUES ($1,$2,NULL)', ['repeated', owner]);
    await state.db.query(
      'INSERT INTO generation_runs(id,owner_id,stage_id,input) VALUES($1,$2,$3,$4)',
      [
        'repeated',
        owner,
        'repeated',
        JSON.stringify({
          customPoem: { title: '叠句', author: '学子', text: '归去来兮，归去来兮。' },
        }),
      ],
    );
    const c = await context('repeated');
    expect(c.verses).toHaveLength(2);
    expect(c.verses[0].key).not.toBe(c.verses[1].key);
    const user = await registerShijingUser({ username: 'revoked-notes', password: 'secret3' });
    await state.db.query('DELETE FROM shijing_sessions WHERE user_id=$1', [user.user.id]);
    expect(
      (
        await handleStudyNotes(
          request('?view=summary', 'GET', undefined, user.setCookie.split(';')[0]),
        )
      ).status,
    ).toBe(401);
  });
  it('exports more than a server batch rather than just the first 200 notes', async () => {
    const c = await context();
    await state.db.query(
      `INSERT INTO poetry_study_notes(owner_id,id,poem_key,stage_id,poem_title,poem_author,content,request_hash)
      SELECT $1,md5('bulk-note-'||n)::uuid,$2,'poem-a','静夜思','李白','批量札记-'||n,'bulk' FROM generate_series(1,205) AS n`,
      [owner, c.poemKey],
    );
    const markdown = await handleStudyNoteExport(request('/export')).then((r) => r.text());
    expect(markdown).toContain('批量札记-205');
    expect(markdown).toContain('批量札记-1');
  });
  it('keeps notes editable/exportable after source deletion but refuses new creation', async () => {
    const { body, note } = await create('保留这条札记');
    await state.db.query('UPDATE stage_meta SET deleted_at=now() WHERE stage_id=$1', ['poem-a']);
    expect(
      (await handleStudyNotes(request('', 'POST', { ...body, id: randomUUID() }))).status,
    ).toBe(404);
    expect(
      (
        await handleStudyNotes(
          request('', 'PATCH', {
            id: note.id,
            expectedRevision: 1,
            content: '课堂删除后仍可编辑',
            tag: null,
          }),
        )
      ).status,
    ).toBe(200);
    expect((await handleStudyNoteExport(request('/export'))).status).toBe(200);
    const groups = await handleStudyNotes(request('?view=groups')).then((r) => r.json());
    expect(groups.groups.find((g: { poemKey: string }) => g.poemKey === note.poemKey).stageId).toBe(
      'poem-same',
    );
  });
});
