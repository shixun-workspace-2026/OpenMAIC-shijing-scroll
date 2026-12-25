import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: state.db,
    withTransaction: (body: (tx: unknown) => Promise<unknown>) => state.db.transaction(body),
  }),
}));
vi.mock('@/lib/server/poetry-geo-photo-review', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/poetry-geo-photo-review')>();
  return {
    ...actual,
    reviewGeoPhotos: vi.fn(async () => []),
    filterDownloadableGeoPhotos: vi.fn(async (photos: unknown[]) => photos),
    downloadGeoPhoto: vi.fn(async () => ({
      bytes: Buffer.from([255, 216, 255]),
      contentType: 'image/jpeg',
    })),
  };
});
vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: (req: Request, body: (p: unknown, h: Headers) => Promise<Response>) =>
    body({ ownerId: 'anon:test' }, new Headers()),
}));
import { ensureAuthSchema, hashSessionToken } from '@/lib/server/shijing-auth';
import { ensureGallerySchema, readGalleryState } from '@/lib/server/poetry-geo-photos';
import { resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';
import { GET, POST, PUT } from '@/app/api/admin/geography/photos/route';
import { GET as publicGallery } from '@/app/api/poetry/geography/photo/route';
import { reviewGeoPhotos } from '@/lib/server/poetry-geo-photo-review';
const admin = 'a'.repeat(64),
  user = 'b'.repeat(64);
function request(path: string, token: string | null = admin, body?: unknown, origin?: string) {
  return new NextRequest(`http://localhost${path}`, {
    method: body === undefined ? 'GET' : 'PUT',
    headers: {
      ...(token ? { cookie: `shijing_session=${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(origin ? { origin } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const url = '/api/admin/geography/photos?place=姑苏城&modernName=江苏省苏州市';
const pub = '/api/poetry/geography/photo?place=姑苏城&modernName=江苏省苏州市';
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://unused/test');
  delete (globalThis as Record<symbol, unknown>)[
    Symbol.for('openmaic.poetry-geo-gallery.schema-v1')
  ];
  state.db = new PGlite();
  await ensureAuthSchema();
  await ensureGallerySchema();
  for (const [id, role, token] of [
    ['admin', 'admin', admin],
    ['user', 'user', user],
  ]) {
    await state.db.query(
      `INSERT INTO shijing_users (id,username,display_name,password_hash,role) VALUES ($1,$1,$1,'unused',$2)`,
      [id, role],
    );
    await state.db.query(
      `INSERT INTO shijing_sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+INTERVAL '1 day')`,
      [hashSessionToken(token), id],
    );
  }
});
afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});
describe('administrator gallery persistence and public media', () => {
  it('requires an active administrator session for reads and writes', async () => {
    expect((await GET(request(url, null))).status).toBe(401);
    expect((await GET(request(url, user))).status).toBe(403);
    expect((await PUT(request(url, user, {}))).status).toBe(403);
    expect((await PUT(request(url, admin, {}, 'https://elsewhere.example'))).status).toBe(403);
  });
  it('lets an administrator upload a validated image into the current place gallery', async () => {
    const gallery = await (await GET(request(url))).json();
    const bytes = await sharp({
      create: { width: 640, height: 360, channels: 3, background: '#52785f' },
    })
      .jpeg()
      .toBuffer();
    const makeRequest = (token: string, file: File) => {
      const form = new FormData();
      form.set('place', '姑苏城');
      form.set('modernName', '江苏省苏州市');
      form.set('revision', String(gallery.revision));
      form.set('file', file);
      return new NextRequest(`http://localhost/api/admin/geography/photos`, {
        method: 'POST',
        headers: { cookie: `shijing_session=${token}` },
        body: form,
      });
    };
    expect(
      (await POST(makeRequest(user, new File([bytes], 'bridge.jpg', { type: 'image/jpeg' }))))
        .status,
    ).toBe(403);
    const response = await POST(
      makeRequest(admin, new File([bytes], '平江桥.JPG', { type: 'image/jpeg' })),
    );
    expect(response.status, await response.clone().text()).toBe(201);
    const uploaded = await response.json();
    expect(uploaded.photo.source).toBe('upload');
    expect(uploaded.photo.caption).toBe('平江桥.JPG');
    const stored = await state.db.query<{ bytes: Uint8Array; mime_type: string }>(
      'SELECT bytes, mime_type FROM poetry_geo_photo_uploads WHERE upload_id=$1',
      [uploaded.uploadId],
    );
    expect(stored.rows[0].mime_type).toBe('image/jpeg');
    expect(stored.rows[0].bytes.length).toBeGreaterThan(100);
    expect((await GET(request(url))).status).toBe(200);
    const badForm = new FormData();
    badForm.set('place', '姑苏城');
    badForm.set('modernName', '江苏省苏州市');
    badForm.set('revision', String(uploaded.revision));
    badForm.set('file', new File(['not an image'], 'fake.jpg', { type: 'image/jpeg' }));
    const badResponse = await POST(
      new NextRequest('http://localhost/api/admin/geography/photos', {
        method: 'POST',
        headers: { cookie: `shijing_session=${admin}` },
        body: badForm,
      }),
    );
    expect(badResponse.status).toBe(400);
    await state.db.query(
      "UPDATE poetry_geo_galleries SET candidates_json='[]'::jsonb WHERE place_key=$1",
      [resolvePhotoProfile('姑苏城', '江苏省苏州市').key],
    );
    await state.db.query('DELETE FROM poetry_geo_photo_uploads WHERE upload_id=$1', [
      uploaded.uploadId,
    ]);
  });
  it('accepts the browser origin matching Host when Next normalizes the internal URL', async () => {
    const gallery = await (await GET(request(url))).json();
    const req = new NextRequest(`http://localhost${url}`, {
      method: 'PUT',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
        cookie: `shijing_session=${admin}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        place: '姑苏城',
        modernName: '江苏省苏州市',
        revision: gallery.revision,
        mode: 'manual',
        selectedIds: gallery.selectedIds,
        blockedIds: [],
      }),
    });
    expect((await PUT(req)).status).toBe(200);
    const attack = new NextRequest(`http://localhost${url}`, {
      method: 'PUT',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://outside.example',
        cookie: `shijing_session=${admin}`,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect((await PUT(attack)).status).toBe(403);
  });
  it('publishes explicit order, persists it and keeps photo IDs stable', async () => {
    const before = await (await GET(request(url))).json();
    expect(before.candidates).toHaveLength(2);
    const selected = [...before.selectedIds].reverse();
    const original = await (await publicGallery(request(pub, null))).json();
    const response = await PUT(
      request(url, admin, {
        place: '姑苏城',
        modernName: '江苏省苏州市',
        revision: before.revision,
        mode: 'manual',
        selectedIds: selected,
        blockedIds: [],
      }),
    );
    expect(response.status).toBe(200);
    const persisted = await readGalleryState(resolvePhotoProfile('姑苏城', '江苏省苏州市'));
    expect(persisted.selected?.map((p) => p.id)).toEqual(selected);
    const after = await (await publicGallery(request(pub, null))).json();
    expect(after.photos.map((p: { id: string }) => p.id)).toEqual(selected);
    const oldUrl = original.photos[0].url;
    expect((await publicGallery(request(oldUrl, null))).status).toBe(200);
    expect(new URL(after.photos[1].url, 'http://localhost').searchParams.get('photoId')).toBe(
      original.photos[0].id,
    );
  });
  it('blocks an image immediately, including its old public raw URL', async () => {
    const gallery = await (await GET(request(url))).json();
    const publicBefore = await (await publicGallery(request(pub, null))).json();
    const blocked = publicBefore.photos[0];
    const selected = gallery.selectedIds.filter((id: string) => id !== blocked.id);
    expect(
      (
        await PUT(
          request(url, admin, {
            place: '姑苏城',
            modernName: '江苏省苏州市',
            revision: gallery.revision,
            mode: 'manual',
            selectedIds: selected,
            blockedIds: [blocked.id],
          }),
        )
      ).status,
    ).toBe(200);
    expect((await publicGallery(request(blocked.url, null))).status).toBe(404);
    const after = await (await publicGallery(request(pub, null))).json();
    expect(after.photos.some((p: { id: string }) => p.id === blocked.id)).toBe(false);
  });
  it('rejects stale edits and unknown photo IDs', async () => {
    const gallery = await (await GET(request(url))).json();
    const body = {
      place: '姑苏城',
      modernName: '江苏省苏州市',
      revision: gallery.revision - 1,
      mode: 'manual',
      selectedIds: [],
      blockedIds: [],
    };
    expect((await PUT(request(url, admin, body))).status).toBe(409);
    expect(
      (
        await PUT(
          request(url, admin, {
            ...body,
            revision: gallery.revision,
            selectedIds: ['0'.repeat(64)],
          }),
        )
      ).status,
    ).toBe(400);
    expect((await GET(request(`${url}&photoId=${'0'.repeat(64)}`))).status).toBe(404);
  });
  it('keeps an explicitly empty selection and never starts automatic review for raw media', async () => {
    const gallery = await (await GET(request(url))).json();
    expect(
      (
        await PUT(
          request(url, admin, {
            place: '姑苏城',
            modernName: '江苏省苏州市',
            revision: gallery.revision,
            mode: 'manual',
            selectedIds: [],
            blockedIds: [],
          }),
        )
      ).status,
    ).toBe(200);
    const result = await (await publicGallery(request(pub, null))).json();
    expect(result.status).toBe('pending');
    expect(result.photos).toEqual([]);
    expect(
      (
        await publicGallery(
          request('/api/poetry/geography/photo?place=天姥山&raw=1&photoId=invalid', null),
        )
      ).status,
    ).toBe(404);
    expect(reviewGeoPhotos).not.toHaveBeenCalled();
  });
  it('cannot use the raw API as an arbitrary URL proxy', async () => {
    expect(
      (
        await publicGallery(
          request('/api/poetry/geography/photo?place=天姥山&raw=1&imageUrl=http://127.0.0.1', null),
        )
      ).status,
    ).toBe(404);
    expect((await publicGallery(request('/api/poetry/geography/photo?place=', null))).status).toBe(
      400,
    );
  });
  it('persists rejected automatic reviews with expiry instead of repeatedly displaying or reviewing candidates', async () => {
    vi.mocked(reviewGeoPhotos).mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const path = '/api/poetry/geography/photo?place=待核验山&modernName=浙江省绍兴市';
    try {
      // Anonymous GET must remain read-only and never trigger paid review calls.
      const guestRes = await (await publicGallery(request(path, null))).json();
      expect(guestRes.photos).toEqual([]);
      expect(reviewGeoPhotos).toHaveBeenCalledTimes(0);

      const first = await (await publicGallery(request(path, admin))).json();
      const second = await (await publicGallery(request(path, admin))).json();
      expect(first.photos).toEqual([]);
      expect(second.photos).toEqual([]);
      expect(reviewGeoPhotos).toHaveBeenCalledTimes(1);
      const saved = await readGalleryState(resolvePhotoProfile('待核验山', '浙江省绍兴市'));
      expect(saved.expiresAt).toBeGreaterThan(Date.now());
      await state.db.query(
        `UPDATE poetry_geo_galleries SET review_expires_at=now()-INTERVAL '1 minute' WHERE place_key=$1`,
        ['待核验山|浙江省绍兴市'],
      );
      await publicGallery(request(path, admin));
      expect(reviewGeoPhotos).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
