import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  ownerId: 'user:test-owner',
  identify: vi.fn(),
  resolve: vi.fn(),
  providerCalls: [] as string[],
}));

vi.mock('@/lib/config/feature-flags', () => ({ isServerPersistenceConfigured: () => true }));
vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: async (
    _request: Request,
    handler: (principal: { ownerId: string; kind: 'user' }, headers: Headers) => Promise<Response>,
  ) => handler({ ownerId: state.ownerId, kind: 'user' }, new Headers()),
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async (connectionString: string) => {
    if (typeof connectionString !== 'string' || !connectionString.trim()) {
      throw new TypeError('connectionString is required');
    }
    state.providerCalls.push(connectionString);
    return {
      pool: { query: async () => ({ rows: [] }) },
      assetStore: {
        identify: state.identify,
        resolve: state.resolve,
      },
      withTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}),
      assetStoreIn: () => ({}),
    };
  },
}));

import sharp from 'sharp';
import { publicMediaUrl } from '@/lib/poetry/publication-client';
import { clearCoverThumbnailCache } from '@/lib/server/cover-thumbnail';
import { GET } from '@/app/api/poetry/cover/[assetId]/route';

describe('GET /api/poetry/cover/[assetId]', () => {
  let samplePng: Buffer;

  beforeEach(async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://cover-route-test');
    clearCoverThumbnailCache();
    state.providerCalls.length = 0;
    state.identify.mockReset();
    state.resolve.mockReset();
    samplePng = await sharp({
      create: {
        width: 1280,
        height: 720,
        channels: 3,
        background: { r: 120, g: 148, b: 132 },
      },
    })
      .png()
      .toBuffer();
  });

  it('passes DATABASE_URL, compresses cover to WebP, caches in LRU, and serves 304 on ETag match', async () => {
    state.identify.mockResolvedValue({
      mime: 'image/png',
      revision: 1,
      byteLength: samplePng.byteLength,
    });
    state.resolve.mockResolvedValue({
      bytes: new Uint8Array(samplePng),
      mime: 'image/png',
      revision: 1,
    });

    const first = await GET(new Request('http://localhost/api/poetry/cover/ast_cover1'), {
      params: Promise.resolve({ assetId: 'ast_cover1' }),
    });
    expect(first.status).toBe(200);
    expect(state.providerCalls).toEqual(['postgres://cover-route-test']);
    expect(first.headers.get('content-type')).toBe('image/webp');
    expect(first.headers.get('cache-control')).toBe('private, max-age=604800, immutable');
    const etag = first.headers.get('etag');
    expect(etag).toBe('"cover-v1-ast_cover1-1"');
    const firstBytes = new Uint8Array(await first.arrayBuffer());
    expect(firstBytes.byteLength).toBeGreaterThan(0);
    expect(firstBytes.byteLength).toBeLessThan(samplePng.byteLength);
    expect(state.resolve).toHaveBeenCalledTimes(1);

    // Second request hits in-memory LRU without calling resolve again.
    const second = await GET(new Request('http://localhost/api/poetry/cover/ast_cover1'), {
      params: Promise.resolve({ assetId: 'ast_cover1' }),
    });
    expect(second.status).toBe(200);
    expect(state.resolve).toHaveBeenCalledTimes(1);

    // Conditional request with matching ETag returns 304 immediately.
    const third = await GET(
      new Request('http://localhost/api/poetry/cover/ast_cover1', {
        headers: { 'if-none-match': etag! },
      }),
      { params: Promise.resolve({ assetId: 'ast_cover1' }) },
    );
    expect(third.status).toBe(304);
    expect(state.resolve).toHaveBeenCalledTimes(1);
  });

  it('returns 404 for missing assets and 415 for non-image assets', async () => {
    state.identify.mockResolvedValueOnce(null);
    const missing = await GET(new Request('http://localhost/api/poetry/cover/ast_missing'), {
      params: Promise.resolve({ assetId: 'ast_missing' }),
    });
    expect(missing.status).toBe(404);

    state.identify.mockResolvedValueOnce({ mime: 'video/mp4', revision: 1, byteLength: 1024 });
    const nonImage = await GET(new Request('http://localhost/api/poetry/cover/ast_video'), {
      params: Promise.resolve({ assetId: 'ast_video' }),
    });
    expect(nonImage.status).toBe(415);
  });

  it('builds thumbnail-enabled plaza cover URLs while keeping static and full-res URLs intact', () => {
    expect(publicMediaUrl('pub_123', 'ast_cover1', 3)).toBe(
      '/api/poetry/plaza/pub_123/media?ref=ast_cover1&v=3',
    );
    expect(publicMediaUrl('pub_123', 'ast_cover1', 3, { thumb: true })).toBe(
      '/api/poetry/plaza/pub_123/media?ref=ast_cover1&v=3&thumb=1',
    );
    expect(publicMediaUrl('pub_123', '/poetry/fengqiao-night.webp', 1, { thumb: true })).toBe(
      '/poetry/fengqiao-night.webp',
    );
  });
});
