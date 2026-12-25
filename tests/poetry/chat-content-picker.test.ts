// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContentPicker } from '@/app/plaza/chat/content-picker';
import { findPoetItinerary } from '@/lib/poetry/poet-itineraries';
import type { ChatShareCard, ChatShareKind } from '@/lib/poetry/chat-share';

vi.mock('@/components/poetry/shijing-link', () => ({
  ShijingLink: ({ children, ...props }: React.ComponentProps<'a'>) => createElement('a', props, children),
}));
let root: Root;
let host: HTMLDivElement;
const pick = vi.fn<(card: ChatShareCard) => string | null>();
const poemId = 'cp-' + 'a'.repeat(24);
const workId = 'pub_' + 'b'.repeat(24);
const author = { id: 'libai', name: '李白', dynasty: '唐', shortBio: '诗人李白', bio: '李白，字太白。天宝初至长安。', hasBio: true };
const work = { id: workId, title: '我的枫桥课堂', description: '公开版本', authorName: '我', status: 'published', sceneCount: 4, publishedAt: '2026-12-20T00:00:00Z', coverRef: null };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  pick.mockReset(); pick.mockReturnValue(null);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.startsWith('/api/poetry?')) return Response.json({ poems: [{ id: poemId, title: '枫桥夜泊', author: '张继', dynasty: '唐', preview: '夜半钟声到客船。' }], total: 1 });
    if (url.startsWith('/api/poetry/authors?')) return Response.json({ authors: [author], total: 1 });
    if (url.startsWith('/api/poetry/authors/')) return Response.json({ author });
    if (url.startsWith('/api/poetry/itinerary?')) return Response.json({ itinerary: findPoetItinerary('李白') });
    if (url === '/api/poetry/publications') return Response.json({ items: [work, { ...work, id: 'withdrawn', title: '撤回的作品', status: 'withdrawn' }] });
    if (url.startsWith('/api/poetry/plaza/')) return Response.json(work);
    throw new Error(url);
  }));
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  vi.useRealTimers(); vi.unstubAllGlobals();
});
async function render(kind: ChatShareKind) {
  await act(async () => root.render(createElement(ContentPicker, { kind, initialQuery: '', replace: false, onClose() {}, onPick: pick })));
  await act(async () => vi.advanceTimersByTimeAsync(240));
}
async function click(text: string) {
  const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes(text));
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
}
async function select(label: string, value: string) {
  const el = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  await act(async () => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); });
}

it('searches a poem and requires confirmation before handing the card to the composer', async () => {
  await render('poem'); await click('枫桥夜泊');
  expect(pick).not.toHaveBeenCalled();
  expect(host.textContent).toContain('夜半钟声到客船');
  await click('加入聊天草稿');
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'poem', href: '/poems/' + poemId }));
});
it('can share a place independently of a poem and without loading the map renderer', async () => {
  await render('map');
  const row = host.querySelector<HTMLButtonElement>('[aria-label="舆图搜索结果"] button')!;
  await act(async () => row.click());
  await click('加入聊天草稿');
  expect(pick.mock.calls[0][0].kind).toBe('map');
  expect(new URL(pick.mock.calls[0][0].href, 'https://test').searchParams.get('bioPlace')).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});
it('selects either a complete lifetime route or a particular poet period', async () => {
  await render('map'); await click('诗人行迹');
  await act(async () => vi.advanceTimersByTimeAsync(240));
  await click('李白');
  const stop = findPoetItinerary('李白')!.stops[2];
  await select('行迹分享范围', stop.id); await click('加入聊天草稿');
  const url = new URL(pick.mock.calls[0][0].href, 'https://test');
  expect(url.searchParams.get('stop')).toBe(stop.id);
  expect(url.searchParams.has('journey')).toBe(false);
});
it('shares the selected original biography sentence and its anchor', async () => {
  await render('biography'); await click('李白');
  await select('小传分享范围', 'bio-sentence-1'); await click('加入聊天草稿');
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'biography', excerpt: '天宝初至长安。', href: expect.stringContaining('#bio-sentence-1') }));
});
it('offers only published works from the current-owner endpoint', async () => {
  await render('work');
  expect(host.textContent).toContain('我的枫桥课堂');
  expect(host.textContent).not.toContain('撤回的作品');
  await click('我的枫桥课堂'); await click('加入聊天草稿');
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ kind: 'work', href: '/plaza/' + workId }));
});
it('shows a retry action for a failed query rather than pretending the list is empty', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '诗词库暂时不可用' }, { status: 503 }));
  await render('poem'); expect(host.querySelector('[role="alert"]')?.textContent).toContain('诗词库暂时不可用');
  await click('重试'); await act(async () => vi.advanceTimersByTimeAsync(240));
  expect(host.textContent).toContain('枫桥夜泊');
});
