import { PGlite } from '@electric-sql/pglite';
import type { AssetId } from '@openmaic/storage';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureAssetSchema, PgAssetStore } from '@openmaic/storage/asset/pg';
import { PgAssetByteStore } from '@openmaic/storage/asset/pg-bytes';
import type { Queryable } from '@openmaic/storage/document/pg';

const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', async () => {
  const { PgAssetStore } = await import('@openmaic/storage/asset/pg');
  const { PgAssetByteStore } = await import('@openmaic/storage/asset/pg-bytes');
  return {
    getServerPersistenceProvider: async () => ({
      pool: state.db,
      withTransaction: (body: (tx: unknown) => Promise<unknown>) => state.db.transaction(body),
      assetStoreIn: (tx: Queryable) =>
        new PgAssetStore(tx, {
          withTransaction: (body) => body(tx),
          byteStore: new PgAssetByteStore(tx),
        }),
    }),
  };
});
import { registerShijingUser } from '@/lib/server/shijing-auth';
import {
  handlePublicationRequest,
  handlePlazaRequest,
  handleAdminPublicationRequest,
} from '@/lib/server/poetry-publications';

let ownerId: string, otherId: string, ownerCookie: string, otherCookie: string, adminCookie: string;
let image: AssetId, audio: AssetId, otherImage: AssetId;
let assetStore: PgAssetStore;
let sequence = 0;
const req = (path: string, method = 'GET', body?: unknown, cookie = ownerCookie) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { cookie, origin: 'http://localhost', 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const author = (id = '', method = 'GET', body?: unknown, cookie = ownerCookie) =>
  handlePublicationRequest(
    req(`/api/poetry/publications${id ? `/${id}` : ''}`, method, body, cookie),
  );
const publicRead = (path = '') =>
  handlePlazaRequest(req(`/api/poetry/plaza${path}`, 'GET', undefined, ''));
const publish = (id: string, input: Record<string, unknown> = {}) =>
  author(id, 'POST', {
    title: '春晓',
    description: '一场春雨，一夜花落。',
    coverRef: image,
    ...input,
  });

async function draft(
  options: { complete?: boolean; owner?: string; ref?: string; audioRef?: string } = {},
) {
  const id = `draft-${++sequence}`;
  await state.db.query('INSERT INTO document_stages VALUES ($1,$2,$3,1000,1000,$4)', [
    id,
    '春晓',
    '原稿简介',
    JSON.stringify({ id, name: '春晓', providerKey: 'private-key' }),
  ]);
  await state.db.query(
    'INSERT INTO stage_meta (stage_id,owner_id,generation_complete) VALUES ($1,$2,$3)',
    [id, options.owner ?? `user:${ownerId}`, options.complete !== false],
  );
  await state.db.query('INSERT INTO document_scenes VALUES ($1,$2,0,$3)', [
    id,
    `${id}-scene`,
    JSON.stringify({
      id: `${id}-scene`,
      title: '春眠不觉晓',
      type: 'slide',
      privateNote: 'private-note',
      content: {
        type: 'slide',
        canvas: {
          id: 'slide-1',
          viewportSize: 1000,
          viewportRatio: 0.5625,
          background: { type: 'solid', color: '#f8f5ed' },
          elements: [
            {
              id: 'text-1',
              type: 'text',
              left: 50,
              top: 30,
              width: 500,
              height: 100,
              content: '<p>春眠不觉晓</p><script>steal()</script>',
              prompt: 'private-prompt',
            },
            {
              id: 'image-1',
              type: 'image',
              left: 50,
              top: 150,
              width: 300,
              height: 200,
              src: options.ref ?? image,
            },
            {
              id: 'line-1',
              type: 'line',
              left: 20,
              top: 20,
              width: 100,
              start: [0, 0],
              end: [100, 50],
              style: 'dashed',
              color: '#a33',
              points: ['', 'arrow'],
              curve: [40, 10],
            },
            {
              id: 'shape-1',
              type: 'shape',
              left: 20,
              top: 400,
              width: 300,
              height: 100,
              viewBox: [300, 100],
              path: 'M0 0 L300 0 L300 100 L0 100 Z',
              fill: '#111111',
              text: {
                content: '<p>夜来风雨声</p>',
                defaultFontName: 'Noto Serif SC',
                defaultColor: '#ffffff',
                align: 'middle',
                lineHeight: 1.4,
                wordSpace: 2,
                paragraphSpace: 8,
                type: 'text',
              },
            },
          ],
        },
      },
      actions: [
        {
          type: 'speech',
          text: '春日清晨，鸟鸣唤醒诗人。',
          audioId: options.audioRef ?? audio,
          voice: { apiKey: 'private-voice' },
        },
      ],
      chatHistory: ['private-chat'],
    }),
  ]);
  return id;
}

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://plaza-test');
  state.db = new PGlite();
  const owner = await registerShijingUser({
    username: 'poet',
    displayName: '青衫客',
    password: 'poet-secret',
  });
  const other = await registerShijingUser({
    username: 'other',
    displayName: '远游学子',
    password: 'other-secret',
  });
  const admin = await registerShijingUser({
    username: 'admin',
    displayName: '广场管理',
    password: 'admin-secret',
  });
  ownerId = owner.user.id;
  otherId = other.user.id;
  ownerCookie = owner.setCookie.split(';')[0];
  otherCookie = other.setCookie.split(';')[0];
  adminCookie = admin.setCookie.split(';')[0];
  await state.db.query("UPDATE shijing_users SET role='admin' WHERE id=$1", [admin.user.id]);
  await state.db.exec(`
    CREATE TABLE document_stages(id TEXT PRIMARY KEY,name TEXT,description TEXT,created_at DOUBLE PRECISION,updated_at DOUBLE PRECISION,data JSONB);
    CREATE TABLE stage_meta(stage_id TEXT PRIMARY KEY REFERENCES document_stages(id) ON DELETE CASCADE,owner_id TEXT,is_public BOOLEAN DEFAULT false,published_at DOUBLE PRECISION,generation_complete BOOLEAN DEFAULT false,deleted_at TIMESTAMPTZ);
    CREATE TABLE document_scenes(stage_id TEXT,id TEXT,scene_order DOUBLE PRECISION,data JSONB);
    CREATE TABLE document_outlines(stage_id TEXT PRIMARY KEY,data JSONB);
    CREATE TABLE poetry_library(title TEXT,author TEXT,normalized_title TEXT,paragraphs JSONB);
  `);
  await ensureAssetSchema(state.db);
  assetStore = new PgAssetStore(state.db, {
    withTransaction: (body) => state.db.transaction(body),
    byteStore: new PgAssetByteStore(state.db),
  });
  image = await assetStore.put(
    { key: `owner:user:${ownerId}` },
    new Blob(['original-image'], { type: 'image/png' }),
  );
  audio = await assetStore.put(
    { key: `owner:user:${ownerId}` },
    new Blob(['narration-audio'], { type: 'audio/mpeg' }),
  );
  otherImage = await assetStore.put(
    { key: `owner:user:${otherId}` },
    new Blob(['foreign-image'], { type: 'image/png' }),
  );
});
afterAll(async () => {
  await state.db?.close();
  vi.unstubAllEnvs();
});

describe('poetry public plaza', () => {
  async function recitationDraft() {
    const id = await draft();
    const video = await assetStore.put(
      { key: `owner:user:${ownerId}` },
      new Blob(['poem-video'], { type: 'video/mp4' }),
    );
    const sceneRows = await state.db.query<{
      data: { content: { canvas: { elements: Record<string, unknown>[] } } };
    }>('SELECT data FROM document_scenes WHERE stage_id=$1', [id]);
    const scene = sceneRows.rows[0].data;
    scene.content.canvas.elements.push(
      { id: 'gen_vid_poetry_shot_a', type: 'video', src: video },
      {
        id: 'verse',
        type: 'text',
        content: '<p>春眠不觉晓，处处闻啼鸟。</p><p>画面以风声传达清晨，情绪由讲解完成。</p>',
      },
    );
    await state.db.query('UPDATE document_scenes SET data=$2 WHERE stage_id=$1', [
      id,
      JSON.stringify(scene),
    ]);
    const plan = {
      poemId: 'custom-spring',
      verses: [
        { id: 'line-1', text: '春眠不觉晓，' },
        { id: 'line-2', text: '处处闻啼鸟。' },
      ],
      lessons: [],
      shots: [{ id: 'a', method: 'image-to-video', durationMs: 6500 }],
      cues: [
        { shotId: 'a', verseId: 'line-1', recitation: '轻读' },
        { shotId: 'a', verseId: 'line-2', recitation: '收住尾音' },
      ],
      recitationDirection: '平缓诵读',
      privatePrompt: 'private-plan-prompt',
    };
    await state.db.query('INSERT INTO document_outlines VALUES ($1,$2)', [
      id,
      JSON.stringify({ outlines: [], poetryPlan: plan }),
    ]);
    return { id, video, plan };
  }

  it('keeps new private work off the public list and requires a signed-in owner to publish', async () => {
    const id = await draft();
    expect((await (await publicRead()).json()).total).toBe(0);
    expect((await author(id, 'POST', { title: '春晓' }, '')).status).toBe(401);
    expect((await author(id, 'POST', { title: '春晓' }, otherCookie)).status).toBe(404);
    expect((await publish(id, { ownerId: otherId })).status).toBe(400);
  });
  it('requires completed work and validates publication metadata and cover ownership', async () => {
    expect((await publish(await draft({ complete: false }))).status).toBe(409);
    const id = await draft();
    expect((await publish(id, { title: ' ' })).status).toBe(400);
    expect((await publish(id, { description: 'x'.repeat(301) })).status).toBe(400);
    expect((await publish(id, { coverRef: otherImage })).status).toBe(400);
    expect((await publish(await draft({ ref: otherImage }))).status).toBe(400);
  });
  it('publishes a safe anonymous-readable snapshot with independent rooted media', async () => {
    const id = await draft();
    const result = await publish(id);
    expect(result.status).toBe(200);
    const publication = (await result.json()).publication;
    const detail = await (await publicRead(`/${publication.id}`)).json();
    expect(detail.title).toBe('春晓');
    expect(detail.authorName).toBe('青衫客');
    expect(detail.scenes).toHaveLength(1);
    expect(
      detail.scenes[0].slide.elements.find((e: { type: string }) => e.type === 'line'),
    ).toMatchObject({
      start: [0, 0],
      end: [100, 50],
      style: 'dashed',
      curve: [40, 10],
      points: ['', 'arrow'],
    });
    expect(
      detail.scenes[0].slide.elements.find((e: { type: string }) => e.type === 'shape').text,
    ).toMatchObject({
      defaultFontName: 'Noto Serif SC',
      defaultColor: '#ffffff',
      lineHeight: 1.4,
      wordSpace: 2,
      paragraphSpace: 8,
      align: 'middle',
    });
    expect(JSON.stringify(detail)).not.toMatch(
      /private-note|private-key|private-chat|private-voice|private-prompt|<script>/,
    );
    const copied = detail.scenes[0].slide.elements.find(
      (e: { type: string }) => e.type === 'image',
    ).src;
    expect(copied).not.toBe(image);
    const media = await publicRead(`/${publication.id}/media?ref=${encodeURIComponent(copied)}`);
    expect(media.status).toBe(200);
    expect(await media.text()).toBe('original-image');
    expect(media.headers.get('cache-control')).toBe('no-store');
    const ranged = req(
      `/api/poetry/plaza/${publication.id}/media?ref=${copied}`,
      'GET',
      undefined,
      '',
    );
    ranged.headers.set('range', 'bytes=0-7');
    const partial = await handlePlazaRequest(ranged);
    expect(partial.status).toBe(206);
    expect(await partial.text()).toBe('original');
    expect((await publicRead(`/${publication.id}/media?ref=${image}`)).status).toBe(404);
    const roots = await state.db.query<{ asset_id: string }>(
      'SELECT asset_id FROM asset_root_refs WHERE root_kind=$1',
      ['shijing-publication'],
    );
    expect(roots.rows.some((row) => row.asset_id === copied)).toBe(true);
  });
  it('preserves the public version through draft edits and original asset replacement until explicit update', async () => {
    const id = await draft();
    const pub = (await (await publish(id, { title: '公开初稿' })).json()).publication;
    const before = await (await publicRead(`/${pub.id}`)).json();
    const oldRef = before.scenes[0].slide.elements.find(
      (e: { type: string }) => e.type === 'image',
    ).src;
    await assetStore.replace(
      { key: `owner:user:${ownerId}` },
      image,
      new Blob(['updated-image'], { type: 'image/png' }),
    );
    await state.db.query(
      "UPDATE document_scenes SET data=jsonb_set(data,'{title}','\"草稿新标题\"') WHERE stage_id=$1",
      [id],
    );
    expect((await (await publicRead(`/${pub.id}`)).json()).scenes[0].title).toBe('春眠不觉晓');
    expect(await (await publicRead(`/${pub.id}/media?ref=${oldRef}`)).text()).toBe(
      'original-image',
    );
    const updated = (await (await publish(id, { title: '公开更新稿' })).json()).publication;
    expect(updated.id).toBe(pub.id);
    expect(updated.revision).toBe(2);
    const after = await (await publicRead(`/${pub.id}`)).json();
    expect(after.scenes[0].title).toBe('草稿新标题');
    expect((await publicRead(`/${pub.id}/media?ref=${oldRef}`)).status).toBe(404);
    const oldRoots = await state.db.query(
      'SELECT asset_id FROM asset_root_refs WHERE asset_id=$1',
      [oldRef],
    );
    expect(oldRoots.rows).toHaveLength(0);
  });
  it('allows literal public search and bounded pagination', async () => {
    const id = await draft();
    await publish(id, { title: '独特的月色' });
    const found = await (await publicRead('?q=独特的月色&pageSize=1')).json();
    expect(found.total).toBe(1);
    expect(found.items[0].title).toBe('独特的月色');
    expect((await (await publicRead('?q=%25')).json()).total).toBe(0);
    expect((await publicRead('?page=0')).status).toBe(400);
  });
  it('withdraws a publication and immediately refuses its content and media while retaining the original', async () => {
    const id = await draft();
    const pub = (await (await publish(id)).json()).publication;
    const detail = await (await publicRead(`/${pub.id}`)).json();
    const ref = detail.coverRef;
    expect((await author(id, 'DELETE', {})).status).toBe(200);
    expect((await publicRead(`/${pub.id}`)).status).toBe(404);
    expect((await publicRead(`/${pub.id}/media?ref=${ref}`)).status).toBe(404);
    expect(
      (await state.db.query('SELECT id FROM document_stages WHERE id=$1', [id])).rows,
    ).toHaveLength(1);
  });
  it('supports admin removal, blocks author bypass, and restores to private rather than automatically republishing', async () => {
    const id = await draft();
    const pub = (await (await publish(id)).json()).publication;
    const admin = (body: unknown, cookie = adminCookie) =>
      handleAdminPublicationRequest(req(`/api/admin/publications/${pub.id}`, 'POST', body, cookie));
    expect((await admin({ action: 'remove' }, ownerCookie)).status).toBe(403);
    expect((await admin({ action: 'remove' })).status).toBe(200);
    expect((await publicRead(`/${pub.id}`)).status).toBe(404);
    expect((await publish(id)).status).toBe(409);
    expect((await author(id, 'DELETE', {})).status).toBe(409);
    expect((await admin({ action: 'restore' })).status).toBe(200);
    expect((await publicRead(`/${pub.id}`)).status).toBe(404);
    expect((await publish(id)).status).toBe(200);
  });
  it('hides removed originals and disabled authors from every public endpoint', async () => {
    const id = await draft();
    const pub = (await (await publish(id)).json()).publication;
    await state.db.query('UPDATE stage_meta SET deleted_at=now() WHERE stage_id=$1', [id]);
    expect((await publicRead(`/${pub.id}`)).status).toBe(404);
    expect(
      (
        await state.db.query<{ asset_ids: string[] }>(
          'SELECT asset_ids FROM shijing_publications WHERE id=$1',
          [pub.id],
        )
      ).rows[0].asset_ids,
    ).toEqual([]);
    const id2 = await draft();
    const pub2 = (await (await publish(id2)).json()).publication;
    await state.db.query("UPDATE shijing_users SET status='disabled' WHERE id=$1", [ownerId]);
    expect((await publicRead(`/${pub2.id}`)).status).toBe(404);
    await state.db.query("UPDATE shijing_users SET status='active' WHERE id=$1", [ownerId]);
  });
  it('returns only the current author publication states and a selected author admin listing', async () => {
    const own = await (await author()).json();
    expect(own.items.length).toBeGreaterThan(0);
    const other = await (await author('', 'GET', undefined, otherCookie)).json();
    expect(other.items).toEqual([]);
    const admin = await handleAdminPublicationRequest(
      req(`/api/admin/publications?ownerId=user:${ownerId}`, 'GET', undefined, adminCookie),
    );
    expect(admin.status).toBe(200);
    expect((await admin.json()).items.length).toBeGreaterThan(0);
  });
  it('publishes pure-poem cue metadata with copied media and keeps it frozen through private draft edits', async () => {
    const { id, video, plan } = await recitationDraft();
    const publication = (await (await publish(id)).json()).publication;
    const detail = await (await publicRead(`/${publication.id}`)).json();
    expect(detail.filmManifest.shots).toHaveLength(1);
    expect(detail.filmManifest.shots[0]).toMatchObject({
      verseText: '春眠不觉晓， 处处闻啼鸟。',
      defaultDurationMs: 6500,
      narrationText: '',
      audioIds: [],
      recitationCue: '轻读；收住尾音',
    });
    expect(detail.filmManifest.recitationDirection).toBe('平缓诵读');
    const ref = detail.filmManifest.shots[0].videoRef;
    expect(ref).not.toBe(video);
    expect(detail.scenes[0].media).toContainEqual({ kind: 'video', ref });
    expect(await (await publicRead(`/${publication.id}/media?ref=${ref}`)).text()).toBe(
      'poem-video',
    );
    expect(JSON.stringify(detail)).not.toMatch(
      /private-plan-prompt|private-voice|private-prompt|private-key/,
    );
    plan.verses[0].text = '这是后来修改的私人草稿';
    await state.db.query('UPDATE document_outlines SET data=$2 WHERE stage_id=$1', [
      id,
      JSON.stringify({ outlines: [], poetryPlan: plan }),
    ]);
    const unchanged = await (await publicRead(`/${publication.id}`)).json();
    expect(unchanged.filmManifest).toEqual(detail.filmManifest);
  });

  it('repairs legacy playback from public text and corpus editions without reading the current private plan', async () => {
    const { id, plan } = await recitationDraft();
    const publication = (await (await publish(id)).json()).publication;
    await state.db.query(
      "UPDATE shijing_publications SET payload=payload-'filmManifest' WHERE id=$1",
      [publication.id],
    );
    plan.verses[0].text = '这是后来修改的私人草稿';
    await state.db.query('UPDATE document_outlines SET data=$2 WHERE stage_id=$1', [
      id,
      JSON.stringify({ outlines: [], poetryPlan: plan }),
    ]);
    await state.db.query('INSERT INTO poetry_library VALUES ($1,$2,$1,$3)', [
      '春晓',
      '孟浩然',
      JSON.stringify(['春眠不觉晓，处处闻啼鸟。', '夜来风雨声，花落知多少。']),
    ]);
    await state.db.query('INSERT INTO poetry_library VALUES ($1,$2,$1,$3)', [
      '春晓',
      '同名作者',
      JSON.stringify(['这是另一首诗，不能根据标题混用。']),
    ]);
    const detail = await (await publicRead(`/${publication.id}`)).json();
    expect(detail.filmManifest.shots[0].verseText.replace(/\s/g, '')).toBe(
      '春眠不觉晓，处处闻啼鸟。',
    );
    expect(detail.filmManifest.subtitle).toBe('孟浩然');
    expect(JSON.stringify(detail.filmManifest)).not.toMatch(/画面以风声|私人草稿|这是课堂讲解/);
    const saved = await state.db.query<{ payload: Record<string, unknown> }>(
      'SELECT payload FROM shijing_publications WHERE id=$1',
      [publication.id],
    );
    expect(saved.rows[0].payload).not.toHaveProperty('filmManifest');
    expect(detail.revision).toBe(1);
  });

  it('groups live plaza works by publisher and filters by author query param', async () => {
    const otherAudio = await assetStore.put(
      { key: `owner:user:${otherId}` },
      new Blob(['other-audio'], { type: 'audio/mpeg' }),
    );
    const otherDraftId = await draft({
      owner: `user:${otherId}`,
      ref: otherImage,
      audioRef: otherAudio,
    });
    const otherPubRes = await author(
      otherDraftId,
      'POST',
      {
        title: '登鹳雀楼',
        description: '白日依山尽，黄河入海流。',
        coverRef: otherImage,
      },
      otherCookie,
    );
    expect(otherPubRes.status).toBe(200);

    const all = await (await publicRead('')).json();
    expect(all.authors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: '青衫客' }),
        expect.objectContaining({ name: '远游学子', count: 1 }),
      ]),
    );

    const filtered = await (
      await publicRead(`?author=${encodeURIComponent('远游学子')}`)
    ).json();
    expect(filtered.total).toBe(1);
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0].authorName).toBe('远游学子');
    expect(filtered.items[0].title).toBe('登鹳雀楼');
    expect(filtered.authors.length).toBeGreaterThanOrEqual(2);
  });
});
