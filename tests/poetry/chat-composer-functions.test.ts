// @vitest-environment jsdom
import { act, createElement, createRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChatShareCard } from '@/lib/poetry/chat-share';

vi.mock('next/dynamic', () => ({ default: () => ({ kind, onPick, onClose }: {
  kind: string; onPick: (card: ChatShareCard) => void; onClose: () => void;
}) => createElement('section', { role: 'dialog', 'aria-label': '选择' + kind },
  createElement('button', { type: 'button', onClick: () => onPick({ version: 1, kind: 'poem', title: '枫桥夜泊',
    subtitle: '唐 · 张继', excerpt: '夜半钟声到客船。', href: '/poems/cp-' + 'a'.repeat(24) }) }, '确认选中内容'),
  createElement('button', { type: 'button', onClick: onClose }, '取消选择')) }));
vi.mock('@/components/poetry/shijing-link', () => ({ ShijingLink: ({ children, ...props }: React.ComponentProps<'a'>) => createElement('a', props, children) }));
vi.mock('@/app/plaza/chat/social-client', () => ({ socialPost: vi.fn() }));

import { Composer } from '@/app/plaza/chat/composer';
import { useRoomDelivery } from '@/app/plaza/chat/use-room-delivery';
import { socialPost } from '@/app/plaza/chat/social-client';
import { readChatShare } from '@/lib/poetry/chat-share';

let root: Root;
let host: HTMLDivElement;
const sent = vi.fn();
function Harness({ id = 'test-owner' }: { id?: string }) {
  const [room, setRoom] = useState('friend-a');
  const [editor] = useState(() => createRef<HTMLTextAreaElement>());
  const delivery = useRoomDelivery(id, room, async () => {});
  return createElement('div', null,
    createElement('button', { onClick: () => setRoom('friend-a') }, '好友甲'),
    createElement('button', { onClick: () => setRoom('friend-b') }, '好友乙'),
    createElement(Composer, { key: room, delivery, editor, muted: false, locked: false, group: false, onSent: sent }));
}
beforeEach(async () => {
  sessionStorage.clear(); sent.mockClear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.mocked(socialPost).mockReset(); vi.mocked(socialPost).mockResolvedValue({});
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(createElement(Harness)));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); sessionStorage.clear(); vi.unstubAllGlobals(); });
async function click(label: string) {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(item => item.getAttribute('aria-label') === label || item.textContent?.trim() === label);
  expect(button, label).toBeTruthy();
  await act(async () => button!.click());
}
async function type(value: string) {
  const el = host.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
    el.setSelectionRange(value.length, value.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function key(value: string, extra = {}) {
  await act(async () => host.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, ...extra })));
}
async function attach() {
  await click('打开诗境功能菜单');
  await act(async () => host.querySelector<HTMLButtonElement>('[role="option"]')!.click());
  await click('确认选中内容');
}

it('opens four functions with @ and consumes Enter as selection rather than sending', async () => {
  await type('@');
  expect(host.querySelectorAll('[role="option"]')).toHaveLength(4);
  await key('ArrowDown'); await key('Enter');
  expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('选择map');
  expect(socialPost).not.toHaveBeenCalled();
});
it('preserves prose when removing the typed command and attaches only after confirmation', async () => {
  await type('一起看@诗词'); await key('Enter');
  expect(host.textContent).not.toContain('夜半钟声到客船。');
  await click('确认选中内容');
  expect(host.querySelector('textarea')!.value).toBe('一起看');
  expect(host.textContent).toContain('夜半钟声到客船。');
  expect(socialPost).not.toHaveBeenCalled();
  await click('发送');
  const payload = vi.mocked(socialPost).mock.calls[0][0] as { text: string; target: string; senderId: string };
  expect(payload.target).toBe('friend-a'); expect(payload.senderId).toBe('test-owner');
  expect(readChatShare(payload.text)).toMatchObject({ text: '一起看', card: { kind: 'poem', title: '枫桥夜泊' } });
});
it('keeps card drafts separate for each recipient and excludes them from a different account', async () => {
  await type('甲的附言'); await attach();
  await click('好友乙'); expect(host.querySelector('textarea')!.value).toBe('');
  expect(host.textContent).not.toContain('夜半钟声到客船。');
  await type('乙的附言'); await click('好友甲');
  expect(host.querySelector('textarea')!.value).toBe('甲的附言');
  expect(host.textContent).toContain('夜半钟声到客船。');
  await act(async () => root.render(createElement(Harness, { key: 'other-account', id: 'other-owner' })));
  expect(host.querySelector('textarea')!.value).toBe('');
  expect(host.textContent).not.toContain('夜半钟声到客船。');
});
it('keeps the card and recipient in an explicitly retried delivery without resending the draft', async () => {
  vi.mocked(socialPost).mockRejectedValueOnce(new Error('网络暂不可用'));
  await attach(); await click('发送');
  const first = vi.mocked(socialPost).mock.calls[0][0];
  expect(host.textContent).toContain('网络暂不可用');
  await click('重试');
  expect(vi.mocked(socialPost).mock.calls[1][0]).toEqual(first);
  expect(host.querySelector('textarea')!.value).toBe('');
});
it('does not treat email addresses or IME confirmation as feature selection or message submission', async () => {
  await type('person@example.test'); expect(host.querySelector('[role="listbox"]')).toBeNull();
  await type('@诗词'); await key('Enter', { isComposing: true });
  expect(host.querySelector('[role="listbox"]')).not.toBeNull();
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(socialPost).not.toHaveBeenCalled();
  await key('Escape'); expect(host.querySelector('[role="listbox"]')).toBeNull();
});

it('cancels a previous focus return when the user immediately opens another picker', async () => {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { const id = next++; frames.set(id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  await click('打开诗境功能菜单');
  await act(async () => host.querySelector<HTMLButtonElement>('[role="option"]')!.click());
  await click('取消选择');
  expect(frames.size).toBe(1);
  await type('@舆图'); await key('Enter');
  expect(frames.size).toBe(0);
  expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('选择map');
});

it('reuses the existing content picker from the new poem toolbar button', async () => {
  await click('发送古诗卡片');
  expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('选择poem');
  await click('确认选中内容');
  expect(host.textContent).toContain('夜半钟声到客船。');
  expect(socialPost).not.toHaveBeenCalled();
});

it('sends an uploaded image while retaining the recipient card draft', async () => {
  await type('稍后发送的附言');
  await attach();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    url: '/api/poetry/social/media/media12345', width: 100, height: 80,
  })));
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['image'], 'test.png', { type: 'image/png' })] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  const payload = vi.mocked(socialPost).mock.calls[0][0] as { text: string; target: string };
  expect(payload.target).toBe('friend-a');
  expect(payload.text).toContain('[图片:/api/poetry/social/media/media12345|100x80]');
  expect(host.querySelector('textarea')!.value).toBe('稍后发送的附言');
  expect(host.textContent).toContain('夜半钟声到客船。');
});
