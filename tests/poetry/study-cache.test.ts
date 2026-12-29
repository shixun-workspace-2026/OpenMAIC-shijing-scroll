import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  invalidatePersonalStudyCache,
  loadPersonalStudy,
  prefetchPersonalStudy,
  readCachedPersonalStudy,
  readCachedStudyShelf,
  writeCachedPersonalStudy,
  writeCachedStudyShelf,
  type StudyData,
} from '@/lib/poetry/study-cache';

const sampleStudy: StudyData = {
  stages: [
    { id: 'stage-old', name: '《静夜思》', sceneCount: 2, createdAt: 100, updatedAt: 100 },
    { id: 'stage-new', name: '《山行》', sceneCount: 3, createdAt: 200, updatedAt: 300 },
  ],
  runs: [],
  stageCovers: { 'stage-new': 'ast_new' },
};

describe('personal study client cache', () => {
  afterEach(() => {
    invalidatePersonalStudyCache();
    vi.unstubAllGlobals();
  });

  it('normalizes stage order and isolates entries strictly by ownerKey', () => {
    writeCachedPersonalStudy('1:user-a', sampleStudy);
    const cached = readCachedPersonalStudy('1:user-a');
    expect(cached?.stages.map((s) => s.id)).toEqual(['stage-new', 'stage-old']);
    expect(readCachedPersonalStudy('2:user-b')).toBeNull();
    expect(readCachedPersonalStudy('2:user-a')).toBeNull();
  });

  it('deduplicates concurrent prefetch and mount loads for the same owner', async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const prefetchPromise = prefetchPersonalStudy('1:user-a');
    const mountPromise = loadPersonalStudy('1:user-a');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(new Response(JSON.stringify(sampleStudy), { status: 200 }));
    const [prefetched, mounted] = await Promise.all([prefetchPromise, mountPromise]);

    expect(prefetched?.stages[0]?.id).toBe('stage-new');
    expect(mounted.stages[0]?.id).toBe('stage-new');
    expect(readCachedPersonalStudy('1:user-a')?.stages.length).toBe(2);
  });

  it('ignores stale responses if owner identity changed mid-flight', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(sampleStudy), { status: 200 })),
    );

    await prefetchPersonalStudy('1:user-a', () => false);
    expect(readCachedPersonalStudy('1:user-a')).toBeNull();
  });

  it('invalidates study and shelf caches on sign-out or explicit reset', () => {
    writeCachedPersonalStudy('1:user-a', sampleStudy);
    writeCachedStudyShelf('1:user-a', [
      {
        id: 'cp-111111111111111111111111',
        title: '静夜思',
        author: '李白',
        dynasty: '唐',
        collection: '唐诗',
        preview: '床前明月光',
      },
    ]);
    expect(readCachedStudyShelf('1:user-a')?.length).toBe(1);

    invalidatePersonalStudyCache('1:user-a');
    expect(readCachedPersonalStudy('1:user-a')).toBeNull();
    expect(readCachedStudyShelf('1:user-a')).toBeNull();
  });
});
