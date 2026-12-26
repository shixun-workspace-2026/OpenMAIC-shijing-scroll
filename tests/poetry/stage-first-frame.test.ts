import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  rows: [] as Array<{
    owner_id: string;
    scene_id: string;
    element: { id: string; type: string; mediaRef: string; poster?: string };
  }>,
  query: vi.fn(),
  decode: vi.fn(),
  store: vi.fn(),
  mutate: vi.fn(),
  owner: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: { query: state.query },
    assetStore: { resolve: state.resolve },
  }),
}));
vi.mock('@/lib/server/video-first-frame', () => ({ extractVideoFirstFrame: state.decode }));
vi.mock('@/lib/server/store-generated-asset', () => ({ storeGeneratedAssetOrThrow: state.store }));
vi.mock('@/lib/server/agent-runtime/owner-scoped-documents', () => ({
  getOwnerScopedDocumentStore: state.owner,
}));
import { ensureStageFirstFrame } from '@/lib/server/stage-first-frame';

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [
    {
      owner_id: 'user:alice',
      scene_id: 'scene-1',
      element: { id: 'v1', type: 'video', mediaRef: 'video-1', poster: 'missing' },
    },
  ];
  state.query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('FROM stage_meta')) return { rows: state.rows };
    if (sql.includes("mime LIKE 'video/%'"))
      return {
        rows:
          params[0] === 'video-1'
            ? [{ id: 'video-1', principal: 'owner:user:alice', content_hash: 'sha256-video' }]
            : [],
      };
    return { rows: [] };
  });
  state.resolve.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]) });
  state.decode.mockResolvedValue(new Uint8Array([255, 216, 255]));
  state.store.mockResolvedValue('cover-1');
  state.owner.mockResolvedValue({ mutateScene: state.mutate });
  state.mutate.mockImplementation(async (_stage, _scene, fn) =>
    Boolean(
      fn({
        content: { type: 'slide', canvas: { elements: state.rows.map((row) => row.element) } },
      }),
    ),
  );
});
describe('first-video work covers', () => {
  it('repairs a missing poster, binds provenance and writes through the owner store', async () => {
    expect(await ensureStageFirstFrame('stage-1')).toBe('cover-1');
    expect(state.rows[0].element.poster).toBe('cover-1');
    expect(state.store).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'user:alice',
        firstFrameOf: 'sha256-video',
        kind: 'poster',
        mimeType: 'image/jpeg',
      }),
    );
    expect(state.owner).toHaveBeenCalledWith('user:alice');
    expect(
      state.query.mock.calls.find(([sql]) => sql.includes("mime LIKE 'video/%'"))?.[1],
    ).toEqual(['video-1', ['owner:user:alice', 'shared']]);
  });
  it('skips unavailable clips and uses the first valid video, even if a later poster exists', async () => {
    state.rows.unshift({
      owner_id: 'user:alice',
      scene_id: 'scene-0',
      element: { id: 'v0', type: 'video', mediaRef: 'deleted-video', poster: 'later-image' },
    });
    expect(await ensureStageFirstFrame('stage-2')).toBe('cover-1');
    expect(state.resolve).toHaveBeenCalledWith({ key: 'owner:user:alice' }, 'video-1');
  });
  it('reuses a verified source-matching poster without decoding or writing', async () => {
    const base = state.query.getMockImplementation()!;
    state.query.mockImplementation(async (sql, params) =>
      sql.includes("meta->>'firstFrameOf'")
        ? { rows: [{ id: 'cached', principal: 'owner:user:alice' }] }
        : base(sql, params),
    );
    state.resolve.mockResolvedValue({ bytes: new Uint8Array([255, 216, 255]) });
    expect(await ensureStageFirstFrame('stage-3')).toBe('cached');
    expect(state.decode).not.toHaveBeenCalled();
    expect(state.store).not.toHaveBeenCalled();
  });
  it('does not attach a stale cover after a concurrent video replacement', async () => {
    state.mutate.mockImplementation(async (_stage, _scene, fn) =>
      Boolean(
        fn({
          content: {
            type: 'slide',
            canvas: { elements: [{ id: 'v1', type: 'video', mediaRef: 'new-video' }] },
          },
        }),
      ),
    );
    expect(await ensureStageFirstFrame('stage-4')).toBeNull();
  });
  it('repairs a matching poster whose metadata survived but whose bytes disappeared', async () => {
    const base = state.query.getMockImplementation()!;
    state.query.mockImplementation(async (sql, params) =>
      sql.includes("meta->>'firstFrameOf'")
        ? { rows: [{ id: 'cached', principal: 'owner:user:alice' }] }
        : base(sql, params),
    );
    state.resolve.mockImplementation(async (_principal, id) =>
      id === 'cached' ? null : { bytes: new Uint8Array([1, 2, 3]) },
    );
    expect(await ensureStageFirstFrame('stage-missing-bytes')).toBe('cover-1');
    expect(state.decode).toHaveBeenCalledTimes(1);
  });
  it('coalesces simultaneous repairs of the same stage', async () => {
    expect(
      await Promise.all([ensureStageFirstFrame('stage-5'), ensureStageFirstFrame('stage-5')]),
    ).toEqual(['cover-1', 'cover-1']);
    expect(state.decode).toHaveBeenCalledTimes(1);
  });
  it('leaves courses without a video unchanged', async () => {
    state.rows = [];
    expect(await ensureStageFirstFrame('stage-6')).toBeNull();
    expect(state.store).not.toHaveBeenCalled();
  });
});
