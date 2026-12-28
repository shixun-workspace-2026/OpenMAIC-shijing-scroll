// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ShijingGuideProvider, ShijingGuideTrigger } from '@/components/poetry/shijing-usage-guide';
import { guideSectionForPath } from '@/lib/poetry/usage-guide';

vi.mock('next/link', () => ({
  default: ({ children, onClick, ...props }: React.ComponentProps<'a'>) =>
    createElement(
      'a',
      {
        ...props,
        onClick(event: React.MouseEvent<HTMLAnchorElement>) {
          onClick?.(event);
          event.preventDefault();
        },
      },
      children,
    ),
}));

let host: HTMLDivElement, root: Root;
const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const open = async () => {
  const trigger = host.querySelector<HTMLButtonElement>('button')!;
  await act(async () => {
    trigger.focus();
    trigger.click();
  });
  await flush();
  return trigger;
};
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root.render(
      createElement(
        ShijingGuideProvider,
        null,
        createElement(ShijingGuideTrigger, { section: 'map', label: '舆图操作指南' }),
        createElement('input', { 'aria-label': '页面搜索' }),
        createElement('button', { onClick: () => host.dataset.operated = 'true' }, '操作网页'),
      ),
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  await flush();
  host.remove();
  vi.unstubAllGlobals();
});

it('stays closed until requested, opens the contextual chapter, and switches chapters in place', async () => {
  expect(dialog()).toBeNull();
  await open();
  expect(dialog()?.getAttribute('aria-modal')).toBe('false');
  expect(dialog()?.querySelector('article[aria-label="诗境舆图"]')?.textContent).toContain('Shift');
  const chat = [...dialog()!.querySelectorAll('button')].find(
    (button) => button.textContent === '诗友聊天',
  )!;
  await act(async () => chat.click());
  expect(dialog()?.querySelector('article[aria-label="诗友聊天"]')?.textContent).toContain(
    '某个时期',
  );
  expect(chat.getAttribute('aria-pressed')).toBe('true');
});

it('closes with Escape and returns keyboard focus to the original help button', async () => {
  const trigger = await open();
  expect(dialog()!.contains(document.activeElement)).toBe(true);
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    ),
  );
  await flush();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('allows clicking and typing on the page while the guide stays open', async () => {
  await open();
  expect(document.body.style.pointerEvents).not.toBe('none');
  expect(document.body.getAttribute('data-scroll-locked')).toBeNull();
  expect(host.getAttribute('aria-hidden')).toBeNull();
  const input = host.querySelector('input')!;
  await act(async () => {
    input.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    input.focus();
    input.value = '李白';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelectorAll<HTMLButtonElement>('button')[1].click();
  });
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('李白');
  expect(host.dataset.operated).toBe('true');
  expect(dialog()).not.toBeNull();
});

it('keeps the chapter open when following a feature destination', async () => {
  await open();
  const link = dialog()!.querySelector<HTMLAnchorElement>('a[href="/map"]')!;
  await act(async () => link.click());
  await flush();
  expect(dialog()?.querySelector('article[aria-label="诗境舆图"]')).not.toBeNull();
});

it('minimizes to a title bar and restores the same chapter', async () => {
  await open();
  await act(async () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="收起使用指南"]')!.click());
  expect(dialog()?.dataset.minimized).toBe('true');
  await act(async () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="展开使用指南"]')!.click());
  expect(dialog()?.dataset.minimized).toBe('false');
  expect(dialog()?.querySelector('article[aria-label="诗境舆图"]')).not.toBeNull();
});

it('moves with the keyboard and clamps its header inside the viewport', async () => {
  await open();
  vi.spyOn(dialog()!, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 100, width: 420, height: 500 } as DOMRect);
  const handle = dialog()!.querySelector<HTMLButtonElement>('[aria-label^="移动使用指南"]')!;
  await act(async () => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })));
  expect(dialog()!.style.left).toBe('76px');
  await act(async () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="关闭使用指南"]')!.click());
  expect(dialog()).toBeNull();
});

it('chooses relevant instructions for the current feature', () => {
  expect(guideSectionForPath('/map')).toBe('map');
  expect(guideSectionForPath('/plaza/chat')).toBe('chat');
  expect(guideSectionForPath('/classroom/stage-test')).toBe('classroom');
  expect(guideSectionForPath('/mine')).toBe('study');
});
