// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/poets' }));
vi.mock('next/image', async () => {
  const { forwardRef, createElement } = await import('react');
  return { default: forwardRef<HTMLImageElement, { src: string; alt: string; onLoad: () => void }>((props, ref) =>
    createElement('img', { ref, src: props.src, alt: props.alt, onLoad: props.onLoad })) };
});
vi.mock('@/components/poetry/auth-menu', () => ({ ShijingAuthMenu: () => null }));
vi.mock('@/components/poetry/shijing-bgm-control', () => ({ ShijingBgmControl: () => null }));
vi.mock('@/components/poetry/shijing-usage-guide', () => ({ ShijingGuideTrigger: () => null }));
import { GalleryEntrance } from '@/app/poets/gallery/gallery-entrance';
import { ShijingNavigation } from '@/components/poetry/shijing-navigation';
import { WindowCover } from '@/components/poetry/paper-window';

let root: Root, host: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>, serial: number;
const navigate = vi.fn();
const render = async (cover: 'covered' | null = null) => act(async () => root.render(
  createElement(Fragment, null,
    createElement(ShijingNavigation, { onNavigate: navigate }),
    createElement(WindowCover.Provider, { value: cover }, createElement(GalleryEntrance, { chapters: [
      { id: 'xianqin', name: '先秦', desktop: [7, 18.4], phone: [13.5, 16.5], href: '/poets/gallery?era=xianqin' },
    ] })),
  ),
));
const mural = () => host.querySelector('[data-art-ready]')!;
const frame = async () => act(async () => {
  const pending = [...frames.values()]; frames.clear();
  pending.forEach(callback => callback(performance.now()));
});
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState(null, '', '/poets');
  frames = new Map(); serial = 0; navigate.mockClear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++serial, callback); return serial; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
it('waits for both the image and the page-turn cover before revealing the mural', async () => {
  await render('covered');
  await act(async () => host.querySelector('img')!.dispatchEvent(new Event('load')));
  expect(mural().getAttribute('data-art-ready')).toBe('false');
  await render(null);
  expect(mural().getAttribute('data-art-ready')).toBe('true');
  await render('covered');
  expect(mural().getAttribute('data-art-ready')).toBe('false');
  await render(null);
  expect(mural().getAttribute('data-art-ready')).toBe('true');
});
it('replays on repeated clicks of the current poets navigation without reloading the route', async () => {
  await render();
  await act(async () => host.querySelector('img')!.dispatchEvent(new Event('load')));
  for (let attempt = 0; attempt < 2; attempt++) {
    const link = host.querySelector('nav a[href="/poets"]')!;
    await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })));
    expect(mural().getAttribute('data-art-ready')).toBe('false');
    await frame(); await frame();
    expect(mural().getAttribute('data-art-ready')).toBe('true');
  }
  expect(navigate).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});
