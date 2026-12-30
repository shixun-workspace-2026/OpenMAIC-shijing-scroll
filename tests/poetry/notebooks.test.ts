import { PGlite } from '@electric-sql/pglite';
import { createHash, randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { canonicalPoemNoteKey, sha256HexSync } from '@/lib/poetry/poem-note-key';
import { notebookSourceHref } from '@/lib/poetry/notebook-source';
const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: state.db,
    withTransaction: (fn: (tx: unknown) => Promise<unknown>) => state.db.transaction(fn),
  }),
}));
import { registerShijingUser } from '@/lib/server/shijing-auth';
import { handleNotebooks } from '@/lib/server/poetry-notebooks';
import { ensureStudyNoteSchema } from '@/lib/persistence/study-notes';
let a: string, b: string, owner: string;
const req = (path = '', method = 'GET', body?: unknown, cookie = a) =>
  new Request(`http://localhost/api/poetry/notebooks${path}`, {
    method,
    headers: { cookie, origin: 'http://localhost', 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const call = (path = '', method = 'GET', body?: unknown, cookie = a) =>
  handleNotebooks(req(path, method, body, cookie));
const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const source = (stageId = 'stage-a') => ({
  id: randomUUID(),
  kind: 'verse',
  stageId,
  sceneId: null,
  poemKey: stageId,
  poemTitle: '诗篇',
  poemAuthor: '诗人',
  verseKey: 'v1',
  text: '原诗句',
  label: '原诗',
});
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://notebooks-test');
  state.db = new PGlite();
  const first = await registerShijingUser({ username: 'book-a', password: 'secret1' });
  const second = await registerShijingUser({ username: 'book-b', password: 'secret2' });
  a = first.setCookie.split(';')[0];
  b = second.setCookie.split(';')[0];
  owner = `user:${first.user.id}`;
  await ensureStudyNoteSchema(state.db);
  await state.db.exec(
    `CREATE TABLE document_stages(id TEXT PRIMARY KEY,name TEXT,data JSONB);CREATE TABLE stage_meta(stage_id TEXT PRIMARY KEY,owner_id TEXT,deleted_at TIMESTAMPTZ);CREATE TABLE document_scenes(id TEXT PRIMARY KEY,stage_id TEXT,data JSONB);`,
  );
  for (const s of ['stage-a', 'stage-b']) {
    await state.db.query('INSERT INTO stage_meta VALUES($1,$2,NULL)', [s, owner]);
    await state.db.query('INSERT INTO document_stages VALUES($1,$1,$2)', [s, '{}']);
  }
});
afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});
describe('multi-poem notebooks', () => {
  it('saves biography and map excerpts with return links while rejecting unsafe links', async () => {
    for (const pageHref of ['/poets/%E6%9D%8E%E7%99%BD?dynasty=%E5%94%90', '/map?mode=poet&poet=%E6%9D%8E%E7%99%BD', '/poems/cp-' + 'a'.repeat(24)]) {
      const id = randomUUID();
      const publicSource = { ...source(), stageId: null, pageHref, kind: 'poet' };
      const document = { type: 'doc', content: [{ type: 'excerpt', attrs: { source: publicSource } }, ...doc('读后感').content] };
      expect((await call('', 'POST', { id, title: '行读札记', document })).status).toBe(200);
      const saved = await call(`?id=${id}`).then(r => r.json());
      expect(saved.notebook.availableSourceIds).toContain(publicSource.id);
      expect((await call(`?view=export&id=${id}`).then(r => r.text()))).toContain(pageHref);
      expect((await call(`?id=${id}`, 'GET', undefined, b)).status).toBe(404);
    }
    for (const pageHref of ['https://example.com', '//example.com', '/admin', '/classroom/other', '/map\\evil', '/poems/private', '/poems/cp-abc/extra']) {
      const document = { type: 'doc', content: [{ type: 'excerpt', attrs: { source: { ...source(), stageId: null, pageHref } } }] };
      expect((await call('', 'POST', { id: randomUUID(), title: '无效来源', document })).status).toBe(400);
    }
  });
  it('requires login and scopes list/read/write/delete to current owner', async () => {
    expect((await call('', 'GET', undefined, '')).status).toBe(401);
    const id = randomUUID();
    const body = { id, title: '秋日读诗', document: doc('个人感悟') };
    expect((await call('', 'POST', body)).status).toBe(200);
    expect((await call(`?id=${id}`, 'GET', undefined, b)).status).toBe(404);
    expect(
      (await call('', 'PATCH', { id, expectedRevision: 1, title: '窃改', document: doc('x') }, b))
        .status,
    ).toBe(404);
    expect((await call('', 'DELETE', { id, expectedRevision: 1 }, b)).status).toBe(404);
    expect((await call('', 'GET', undefined, b).then((r) => r.json())).total).toBe(0);
  });
  it('holds multiple poem sources in one editable document and supports retry/conflict', async () => {
    const id = randomUUID();
    const s1 = source(),
      s2 = source('stage-b');
    const document = {
      type: 'doc',
      content: [
        { type: 'excerpt', attrs: { source: s1 } },
        ...doc('比较两首诗').content,
        { type: 'excerpt', attrs: { source: s2 } },
      ],
    };
    const body = { id, title: '两首诗的比较', document };
    const created = await call('', 'POST', body).then((r) => r.json());
    expect(created.notebook.poemCount).toBe(2);
    expect(
      (await call('?view=sources&poemKey=stage-b').then((r) => r.json())).verseTextCounts['原诗句'],
    ).toBe(1);
    expect((await call('', 'POST', body)).status).toBe(200);
    expect((await call('', 'POST', { ...body, title: '不同内容' })).status).toBe(409);
    const changed = {
      id,
      expectedRevision: 1,
      title: body.title,
      document: { ...document, content: [...document.content, ...doc('新的比较').content] },
    };
    expect((await call('', 'PATCH', changed).then((r) => r.json())).notebook.revision).toBe(2);
    expect((await call('', 'PATCH', changed)).status).toBe(409);
    expect(
      (await call('?q=新的比较').then((r) => r.json())).notebooks.some(
        (n: { id: string }) => n.id === id,
      ),
    ).toBe(true);
    const md = await call(`?view=export&id=${id}`).then((r) => r.text());
    expect(md).toContain('比较两首诗');
    expect(md).toContain('新的比较');
    expect(md).toContain('http://localhost/classroom/stage-b');
    await state.db.query("UPDATE stage_meta SET deleted_at=now() WHERE stage_id='stage-a'");
    expect((await call('', 'PATCH', { ...changed, expectedRevision: 2 })).status).toBe(200);
    expect((await call('', 'DELETE', { id, expectedRevision: 3 })).status).toBe(200);
  });
  it('rejects new references to another owner or deleted source and rejects invalid documents', async () => {
    const make = (s: ReturnType<typeof source>) => ({
      id: randomUUID(),
      title: 'bad',
      document: { type: 'doc', content: [{ type: 'excerpt', attrs: { source: s } }] },
    });
    expect((await call('', 'POST', make(source('stage-a')))).status).toBe(404);
    expect((await call('', 'POST', make(source('stage-b')), b)).status).toBe(404);
    expect(
      (
        await call('', 'POST', {
          id: randomUUID(),
          title: 'bad',
          document: { type: 'doc', content: [{ type: 'script' }] },
        })
      ).status,
    ).toBe(400);
  });
  it('imports old cards once without removing them or resurrecting a deleted notebook', async () => {
    const old = randomUUID();
    await state.db.query(
      `INSERT INTO poetry_study_notes(owner_id,id,poem_key,poem_title,poem_author,content,request_hash) VALUES($1,$2,'old-poem','旧诗','作者','旧笔记内容','old')`,
      [owner, old],
    );
    const listed = await call().then((r) => r.json());
    const imported = listed.notebooks.find((n: { title: string }) => n.title === '旧札记·旧诗');
    expect(imported).toBeTruthy();
    const book = await call(`?id=${imported.id}`).then((r) => r.json());
    expect(JSON.stringify(book.notebook.document)).toContain('旧笔记内容');
    expect(
      (await call('', 'DELETE', { id: imported.id, expectedRevision: imported.revision })).status,
    ).toBe(200);
    expect(
      (await call().then((r) => r.json())).notebooks.some(
        (n: { id: string }) => n.id === imported.id,
      ),
    ).toBe(false);
    expect(
      (await state.db.query('SELECT id FROM poetry_study_notes WHERE id=$1', [old])).rows,
    ).toHaveLength(1);
  });
  it('exports every notebook independently of list pagination and treats search wildcards literally', async () => {
    for (let i = 0; i < 13; i++)
      expect(
        (
          await call('', 'POST', {
            id: randomUUID(),
            title: `导出测试${i === 0 ? '100%' : i}`,
            document: doc(`分页以外的正文${i}`),
          })
        ).status,
      ).toBe(200);
    const listed = await call('?q=导出测试').then((r) => r.json());
    expect(listed.total).toBe(13);
    expect(listed.notebooks).toHaveLength(12);
    const md = await call('?view=export&q=不存在&page=2').then((r) => r.text());
    for (let i = 0; i < 13; i++) expect(md).toContain(`分页以外的正文${i}`);
    const literal = await call('?q=100%25').then((r) => r.json());
    expect(literal.total).toBe(1);
    expect((await call('?page=1.5')).status).toBe(400);
  });
  it('unifies poemKey across reading/map/classroom and bridges legacy library/map keys without edition collisions', async () => {
    // 1. Isomorphic SHA-256 matches Node crypto bit-for-bit
    const sample = JSON.stringify(['枫桥夜泊', '张继', ['月落乌啼霜满天', '江枫渔火对愁眠']]);
    expect(sha256HexSync(sample)).toBe(createHash('sha256').update(sample).digest('hex'));

    // 2. Couplet paragraphs (Reading) and clause verses (Classroom/Map) produce the exact same poem:v1 key
    const readingKey = canonicalPoemNoteKey({
      title: '枫桥夜泊',
      author: '张继',
      verses: ['月落乌啼霜满天，江枫渔火对愁眠。', '姑苏城外寒山寺，夜半钟声到客船。'],
    });
    const classroomKey = canonicalPoemNoteKey({
      title: '枫桥夜泊',
      author: '张继',
      verses: ['月落乌啼霜满天，', '江枫渔火对愁眠。', '姑苏城外寒山寺，', '夜半钟声到客船。'],
    });
    const otherEditionKey = canonicalPoemNoteKey({
      title: '枫桥夜泊',
      author: '张继',
      verses: ['月落乌啼霜满天，', '江枫渔火对愁眠。', '姑苏城外寒山寺，', '夜半钟声到画船。'],
    });
    expect(readingKey).toBe(classroomKey);
    expect(readingKey).not.toBe(otherEditionKey);

    // 3. view=sources counts unified key + legacy library:/map:poem: keys, without colliding otherEditionKey
    const id = randomUUID();
    const mkPageSource = (poemKey: string, text: string, pageHref: string) => ({
      id: randomUUID(),
      kind: 'verse',
      stageId: null,
      sceneId: null,
      poemKey,
      poemTitle: '枫桥夜泊',
      poemAuthor: '张继',
      verseKey: null,
      text,
      label: '跨端摘录',
      pageHref,
    });
    const document = {
      type: 'doc',
      content: [
        { type: 'excerpt', attrs: { source: mkPageSource(readingKey, '月落乌啼霜满天，江枫渔火对愁眠。', '/poems/cp-000000000000000000000001') } },
        { type: 'excerpt', attrs: { source: mkPageSource('library:cp-000000000000000000000001', '姑苏城外寒山寺，', '/poems/cp-000000000000000000000001') } },
        { type: 'excerpt', attrs: { source: mkPageSource('map:poem:枫桥夜泊:张继', '夜半钟声到客船。', '/map?q=%E6%9E%AB%E6%A1%A5%E5%A4%9C%E6%B3%8A') } },
        { type: 'excerpt', attrs: { source: mkPageSource(otherEditionKey, '夜半钟声到画船。', '/poems/cp-000000000000000000000002') } },
      ],
    };
    expect((await call('', 'POST', { id, title: '跨端统一测试', document })).status).toBe(200);
    const counts = await call(
      `?view=sources&poemKey=${encodeURIComponent(classroomKey)}&poemTitle=${encodeURIComponent('枫桥夜泊')}&poemAuthor=${encodeURIComponent('张继')}`,
    ).then((r) => r.json());
    expect(counts.total).toBe(3);
    expect(counts.verseTextCounts['月落乌啼霜满天，']).toBe(1);
    expect(counts.verseTextCounts['江枫渔火对愁眠。']).toBe(1);
    expect(counts.verseTextCounts['姑苏城外寒山寺，']).toBe(1);
    expect(counts.verseTextCounts['夜半钟声到客船。']).toBe(1);
    expect(counts.verseTextCounts['夜半钟声到画船。']).toBeUndefined();

    // 4. Legacy bare "/map" source hrefs auto-recover the poem/place query parameters
    const legacyPoemHref = notebookSourceHref({
      id: 'legacy-1',
      kind: 'annotation',
      stageId: null,
      sceneId: null,
      poemKey: 'map:poem:闻官军收河南河北:杜甫',
      poemTitle: '闻官军收河南河北',
      poemAuthor: '杜甫',
      verseKey: null,
      text: '剑外',
      label: '舆图 · 地名笺释',
      pageHref: '/map',
    });
    expect(legacyPoemHref).toBeTruthy();
    const parsedLegacy = new URL(legacyPoemHref!, 'http://localhost');
    expect(parsedLegacy.pathname).toBe('/map');
    expect(parsedLegacy.searchParams.get('q')).toBe('闻官军收河南河北');
    expect(parsedLegacy.searchParams.get('title')).toBe('闻官军收河南河北');
    expect(parsedLegacy.searchParams.get('author')).toBe('杜甫');

    const legacyPlaceHref = notebookSourceHref({
      id: 'legacy-2',
      kind: 'appreciation',
      stageId: null,
      sceneId: null,
      poemKey: 'map:yellow-crane-tower',
      poemTitle: '黄鹤楼',
      poemAuthor: '',
      verseKey: null,
      text: '黄鹤楼',
      label: '诗境舆图 · 黄鹤楼',
      pageHref: '/map',
    });
    expect(legacyPlaceHref).toBe('/map?place=yellow-crane-tower');
  });
});
