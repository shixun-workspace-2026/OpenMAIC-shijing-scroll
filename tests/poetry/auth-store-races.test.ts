import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useShijingAuth, type ShijingAuthSnapshot } from '@/lib/store/shijing-auth';

const snapshot = (id: string): ShijingAuthSnapshot => ({
  mode: 'user',
  ownerId: `user:${id}`,
  user: {
    id,
    username: id,
    displayName: id,
    poetryCode: 'SJ-100001',
    avatar: '',
    signature: '',
    gender: '',
    birthday: '',
    zodiac: '',
    mbti: '',
    region: '',
    createdAt: '',
  },
  courseCount: 1,
  pendingClaim: null,
});
beforeEach(() => {
  useShijingAuth.setState({ ...snapshot('old'), authVersion: 0, loaded: true, loading: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('does not let an old profile refresh overwrite a newly logged-in account', async () => {
  let release!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValueOnce(Response.json(snapshot('new'))),
  );
  const pending = useShijingAuth.getState().refresh();
  await useShijingAuth.getState().login({ username: 'new', password: 'secret' });
  release(Response.json(snapshot('old')));
  await pending;
  expect(useShijingAuth.getState().ownerId).toBe('user:new');
});

it('keeps the signed-in state when logout fails on the server', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('offline', { status: 503 })));
  await expect(useShijingAuth.getState().logout()).rejects.toThrow();
  expect(useShijingAuth.getState().ownerId).toBe('user:old');
  expect(useShijingAuth.getState().mode).toBe('user');
});
