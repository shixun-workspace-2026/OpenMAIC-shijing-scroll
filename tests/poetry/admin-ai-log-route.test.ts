import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  owners: vi.fn(),
  logs: vi.fn(),
  provider: vi.fn(),
}));
vi.mock('@/lib/server/shijing-account-route', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/shijing-account-route')>()),
  accountTransaction: mocks.auth,
}));
vi.mock('@/lib/server/ai-chat-logs', () => ({
  listAiChatLogOwners: mocks.owners,
  listAiChatLogs: mocks.logs,
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: mocks.provider,
}));
import { GET } from '@/app/api/admin/ai-logs/route';
import { AccountRequestError } from '@/lib/server/shijing-account-route';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  mocks.auth.mockResolvedValue(true);
  mocks.provider.mockResolvedValue({ pool: 'test-pool' });
  mocks.owners.mockResolvedValue({ items: [], total: 0 });
  mocks.logs.mockResolvedValue({ items: [], total: 0 });
});

afterEach(() => vi.unstubAllEnvs());

it('serves a grouped directory overview and an owner-scoped log view', async () => {
  expect(
    (await GET(new NextRequest('http://localhost/api/admin/ai-logs?view=owners&q=student'))).status,
  ).toBe(200);
  expect(mocks.auth).toHaveBeenCalledWith(expect.anything(), { admin: true }, expect.any(Function));
  expect(mocks.owners).toHaveBeenCalledWith('test-pool', expect.objectContaining({ q: 'student' }));
  await GET(new NextRequest('http://localhost/api/admin/ai-logs?ownerId=user%3Aone'));
  expect(mocks.logs).toHaveBeenCalledWith(
    'test-pool',
    expect.objectContaining({ ownerId: 'user:one' }),
  );
});

it.each(['owners', 'logs'])('rejects non-admin access before reading the %s view', async (view) => {
  mocks.auth.mockRejectedValue(new AccountRequestError(403, '需要管理员权限。'));
  expect(
    (await GET(new NextRequest(`http://localhost/api/admin/ai-logs?view=${view}`))).status,
  ).toBe(403);
  expect(mocks.owners).not.toHaveBeenCalled();
  expect(mocks.logs).not.toHaveBeenCalled();
  expect(mocks.provider).not.toHaveBeenCalled();
});
