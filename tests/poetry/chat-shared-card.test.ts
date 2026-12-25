// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InkMessage } from '@/app/plaza/chat/ink-stickers';
import { chatBiographyCard, chatJourneyCard, chatPlaceCard } from '@/lib/poetry/chat-share-content';
import { writeChatShare, type ChatShareCard } from '@/lib/poetry/chat-share';
import { buildQuoteMessage, summarizeSocialMessage } from '@/lib/poetry/social-message-format';
import { findPoetItinerary } from '@/lib/poetry/poet-itineraries';
import type { PoetAuthorDetail } from '@/lib/poetry/author-types';

vi.mock('@/components/poetry/shijing-link', () => ({ ShijingLink: ({ children, ...props }: React.ComponentProps<'a'>) => createElement('a', props, children) }));
let root: Root;
let host: HTMLDivElement;
const work: ChatShareCard = { version: 1, kind: 'work', title: '公开的枫桥课堂', subtitle: '诗友甲', excerpt: '一起读诗', href: '/plaza/pub_' + 'c'.repeat(24) };
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: 'pub_' + 'c'.repeat(24), title: '公开的枫桥课堂', coverRef: null, revision: 1 })));
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function render(card: ChatShareCard) {
  await act(async () => root.render(createElement(InkMessage, { text: writeChatShare('来看看', card) })));
}
it('renders each received content card as its precise same-site destination', async () => {
  const author = { name: '李白', dynasty: '唐', bio: '李白，字太白。天宝初至长安。', shortBio: '诗仙' } as PoetAuthorDetail;
  const cards: ChatShareCard[] = [
    { version: 1, kind: 'poem', title: '枫桥夜泊', subtitle: '唐 · 张继', excerpt: '', href: '/poems/cp-' + 'a'.repeat(24) },
    chatPlaceCard('瓜洲渡'), chatJourneyCard(findPoetItinerary('李白')!, 'libai-yongwang'),
    chatBiographyCard(author, 'bio-sentence-1'), work,
  ];
  for (const card of cards) {
    await render(card);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(card.href);
    expect(host.textContent).toContain('来看看');
    expect(host.textContent).not.toContain('[诗境分享]');
  }
});
it('leaves ordinary text and the existing raw poem links readable', async () => {
  const path = '/poems/cp-' + 'a'.repeat(24);
  await act(async () => root.render(createElement(InkMessage, { text: '原来的消息\n' + path })));
  expect(host.textContent).toContain('原来的消息');
  expect(host.querySelector('a')?.getAttribute('href')).toBe(path);
});
it('shows a withdrawn work without an active viewing link', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '作品不存在' }, { status: 404 }));
  await render(work);
  expect(host.textContent).toContain('作品已撤回或暂不可查看');
  expect(host.querySelector('a')).toBeNull();
});
it('keeps a network failure distinct from withdrawal and can retry the cover', async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new Error('network offline'));
  await render(work);
  expect(host.querySelector('a')?.getAttribute('href')).toBe(work.href);
  expect(host.textContent).toContain('封面暂时无法读取');
  const retry = host.querySelector('button')!;
  await act(async () => retry.click());
  expect(host.textContent).not.toContain('封面暂时无法读取');
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('renders a shared map card inside the new quoted reply format', async () => {
  const card = chatPlaceCard('瓜洲渡');
  const text = buildQuoteMessage('诗友甲', '这里在哪里？', writeChatShare('一起看舆图', card));
  await act(async () => root.render(createElement(InkMessage, { text })));
  expect(host.querySelector('a')?.getAttribute('href')).toBe(card.href);
  expect(host.textContent).toContain('诗友甲');
  expect(host.textContent).toContain('这里在哪里？');
  expect(host.textContent).not.toContain('[诗境分享]');
  expect(host.textContent).not.toContain('[引用:');
  expect(summarizeSocialMessage(text)).toContain('[舆图]');
  expect(summarizeSocialMessage(text)).not.toContain('[诗境分享]');
});
