import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/poets/[slug]/route';

const fakes = vi.hoisted(() => ({
  storage: { pool: { query: vi.fn() } },
  getPoetThreadStorage: vi.fn(),
  listPoetThreads: vi.fn(),
  readPoetThread: vi.fn(),
  appendPoetTurn: vi.fn(),
  resolveModel: vi.fn(),
  callLLM: vi.fn(),
}));

vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: (
    req: Request,
    handler: (principal: { ownerId: string }, headers: Headers) => Promise<Response>,
  ) => handler({ ownerId: req.headers.get('test-owner') ?? 'anon:visitor' }, new Headers()),
}));
vi.mock('@/lib/server/poet-conversations', () => fakes);
vi.mock('@/lib/persistence/server-provider', () => ({ getServerPersistenceProvider: vi.fn() }));
vi.mock('@/lib/server/resolve-model', () => ({ resolveModel: fakes.resolveModel }));
vi.mock('@/lib/ai/llm', () => ({ callLLM: fakes.callLLM }));
vi.mock('@/lib/ai/providers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/providers')>();
  return { ...actual, isProviderKeyRequired: () => false };
});

const threadId = '83ca5fd8-47bf-4f84-8026-3d8e868e0c8f';
const params = (slug = 'li-bai') => ({ params: Promise.resolve({ slug }) });

function request(url: string, body?: { content: string; threadId?: string }) {
  const nextUrl = new URL(url, 'http://localhost');
  return Object.assign(
    new Request(nextUrl, body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    { nextUrl },
  ) as unknown as NextRequest;
}

describe('poet conversations', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fakes.getPoetThreadStorage.mockResolvedValue(fakes.storage);
    fakes.listPoetThreads.mockResolvedValue([]);
    fakes.readPoetThread.mockResolvedValue(null);
    fakes.resolveModel.mockResolvedValue({ model: {}, providerId: 'test' });
    fakes.callLLM.mockResolvedValue({ text: '**李白**作答' });
    fakes.storage.pool.query.mockResolvedValue({ rows: [] });
  });

  it('looks up only the current owner and poet, and refuses a missing thread', async () => {
    const query = request(`/api/poets/li-bai?thread=${threadId}`);
    query.headers.set('test-owner', 'user:learner');
    const loaded = await GET(query, params());
    expect(loaded.status).toBe(404);
    expect(fakes.readPoetThread).toHaveBeenCalledWith(
      fakes.storage,
      { ownerId: 'user:learner', slug: 'li-bai' },
      threadId,
    );
    const sent = await POST(
      request('/api/poets/wang-wei', { content: '你好', threadId }),
      params('wang-wei'),
    );
    expect(fakes.readPoetThread).toHaveBeenLastCalledWith(
      fakes.storage,
      { ownerId: 'anon:visitor', slug: 'wang-wei' },
      threadId,
    );
    expect(sent.status).toBe(404);
    expect(fakes.callLLM).not.toHaveBeenCalled();
  });

  it('saves a model-generated turn in a new conversation with the selected poet', async () => {
    const thread = { id: threadId, title: '请说说这句诗', updatedAt: '2026-11-29T00:00:00Z' };
    fakes.appendPoetTurn.mockResolvedValue(thread);

    const sent = await POST(request('/api/poets/li-bai', { content: '请说说这句诗' }), params());
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ thread });
    expect(fakes.callLLM.mock.calls[0]?.[0]).toMatchObject({
      system: expect.stringContaining('李白'),
      messages: [{ role: 'user', content: '请说说这句诗' }],
    });
    expect(fakes.appendPoetTurn).toHaveBeenCalledWith(
      fakes.storage,
      { ownerId: 'anon:visitor', slug: 'li-bai' },
      null,
      expect.objectContaining({ role: 'user', content: '请说说这句诗' }),
      expect.objectContaining({ role: 'assistant', content: '**李白**作答' }),
    );
  });

  it('adds only excerpts attributed to the selected poet to the model context', async () => {
    fakes.storage.pool.query.mockImplementation(async (sql: string) => ({
      rows: sql.includes('FROM poetry_library')
        ? [
            {
              title: '静夜思',
              author: '李白',
              source: 'poetry_library',
              excerpt: '床前明月光，疑是地上霜。',
            },
          ]
        : [],
    }));
    fakes.appendPoetTurn.mockResolvedValue({ id: threadId });
    const sent = await POST(
      request('/api/poets/li-bai', { content: '《静夜思》写了什么？' }),
      params(),
    );
    expect(sent.status).toBe(200);
    expect(fakes.storage.pool.query).toHaveBeenCalledWith(
      expect.stringContaining('normalized_author'),
      [['李白'], '静夜思写了什么', ['静夜思']],
    );
    expect(fakes.callLLM.mock.calls[0]?.[0].system).toContain('床前明月光');
  });

  it('reports read failure and avoids calling the model when history storage is unavailable', async () => {
    fakes.getPoetThreadStorage.mockRejectedValue(Error('offline'));
    expect((await GET(request('/api/poets/li-bai'), params())).status).toBe(503);
    expect((await POST(request('/api/poets/li-bai', { content: '你好' }), params())).status).toBe(
      503,
    );
    expect(fakes.callLLM).not.toHaveBeenCalled();
  });

  it('returns an unavailable reply and persists nothing when the model call fails', async () => {
    fakes.callLLM.mockRejectedValue(Error('unavailable'));
    const sent = await POST(request('/api/poets/li-bai', { content: '你好' }), params());
    expect(sent.status).toBe(502);
    expect(fakes.appendPoetTurn).not.toHaveBeenCalled();
  });
});
