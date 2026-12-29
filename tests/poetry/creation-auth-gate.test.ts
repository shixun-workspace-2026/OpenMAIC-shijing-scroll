import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  owner: 'anon:guest-visitor',
  startGenerationRun: vi.fn(),
  requiredModelRefusal: vi.fn(async () => null),
}));

vi.mock('@/lib/server/identity/resolve', async () =>
  (await import('../helpers/owner-resolution-mock')).ownerResolveModule(() => mocks.owner),
);

vi.mock('@/lib/server/generation/run/start', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/generation/run/start')>()),
  startGenerationRun: mocks.startGenerationRun,
}));

vi.mock('@/lib/server/generate-classroom-job', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/generate-classroom-job')>()),
  requiredModelRefusal: mocks.requiredModelRefusal,
}));

import { POST as postGenerationRun } from '@/app/api/generation-runs/route';
import { POST as postGenerateClassroom } from '@/app/api/generate-classroom/route';

describe('creation auth gate for anonymous guests', () => {
  beforeEach(() => {
    mocks.owner = 'anon:guest-visitor';
    mocks.startGenerationRun.mockReset();
    mocks.requiredModelRefusal.mockReset().mockResolvedValue(null);
  });

  it('rejects anonymous POST /api/generation-runs with 401 and directs guests to login or sample', async () => {
    const req = new NextRequest('http://localhost/api/generation-runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customPoem: { title: '静夜思', author: '李白', text: '床前明月光，疑是地上霜。' },
      }),
    });
    const res = await postGenerationRun(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.errorCode).toBe('UNAUTHENTICATED');
    expect(body.error).toContain('登录');
    expect(body.error).toContain('枫桥夜泊');
    expect(mocks.startGenerationRun).not.toHaveBeenCalled();
  });

  it('rejects anonymous POST /api/generate-classroom with 401', async () => {
    const req = new NextRequest('http://localhost/api/generate-classroom', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: JSON.stringify({ requirement: '讲一下李白的静夜思' }),
    });
    const res = await postGenerateClassroom(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.errorCode).toBe('UNAUTHENTICATED');
    expect(mocks.startGenerationRun).not.toHaveBeenCalled();
  });

  it('allows signed-in user accounts through the creation auth gate', async () => {
    mocks.owner = 'user:alice';
    const req = new NextRequest('http://localhost/api/generation-runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    // Empty body should reach input validation (400), not the 401 auth gate.
    const res = await postGenerationRun(req);
    expect(res.status).toBe(400);
  });
});
