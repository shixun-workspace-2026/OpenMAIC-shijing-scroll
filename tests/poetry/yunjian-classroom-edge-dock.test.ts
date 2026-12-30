// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('streamdown', () => ({ defaultRemarkPlugins: {}, Streamdown: () => null }));
vi.mock('@/lib/store', () => ({
  useStageStore: (select: (state: unknown) => unknown) => select({
    chats: [], scenes: [], stage: { name: '《山行》' }, currentSceneId: null,
  }),
}));
vi.mock('@/components/poetry/ai-evidence-drawer', () => ({ AiEvidenceDrawer: () => null }));
vi.mock('@/components/poetry/study-notes/excerpt-button', () => ({ NotebookExcerptButton: () => null }));

import { YunjianCompanion } from '@/components/roundtable/yunjian-companion';

const edgeKey = 'openmaic.yunjian.edgeDock';
const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;
function pointer(type: string, x: number, y = 300) {
  return new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
}

describe('classroom Yunjian edge hiding', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('innerWidth', 1400);
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-yunjian-present') ? rect(0, 60, 1000, 500) : rect(792, 200, 192, 280);
    });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });
  async function render() {
    await act(async () => root.render(createElement(YunjianCompanion, {
      classroomId: 'test', isLecturing: false, onOpen() {}, onTurn() {},
    })));
  }
  function figure() { return host.querySelector<HTMLButtonElement>('button[aria-label^="向云间先生问诗"]')!; }
  async function drag(endX: number, end = 'pointerup') {
    await act(async () => figure().dispatchEvent(pointer('pointerdown', 880)));
    await act(async () => window.dispatchEvent(pointer('pointermove', endX)));
    await act(async () => window.dispatchEvent(pointer(end, endX)));
  }
  it.each([['left', 8], ['right', 992]] as const)('hides at the %s edge and restores the character without opening chat', async (side, x) => {
    await render();
    await drag(x);
    const tab = host.querySelector<HTMLButtonElement>('button[aria-label="恢复云间先生"]')!;
    expect(tab?.dataset.edge).toBe(side);
    expect(figure()).toBeNull();
    expect(JSON.parse(localStorage.getItem(edgeKey)!)).toEqual({ side, vertical: 0.48 });
    await act(async () => tab.click());
    expect(figure()).not.toBeNull();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(localStorage.getItem(edgeKey)).toBeNull();
  });
  it('does not hide on a middle drag, cancelled drag, or a click near the edge', async () => {
    await render();
    await drag(500);
    await drag(8, 'pointercancel');
    await act(async () => {
      figure().dispatchEvent(pointer('pointerdown', 8));
      window.dispatchEvent(pointer('pointerup', 8));
    });
    expect(host.querySelector('[data-edge]')).toBeNull();
    expect(figure()).not.toBeNull();
  });
  it('supports the compact avatar and remembers edge hiding after remount', async () => {
    localStorage.setItem('openmaic.yunjian.docked', '1');
    await render();
    expect(host.querySelector('video')).toBeNull();
    expect(host.querySelector('img')?.draggable).toBe(false);
    const nativeDrag = new Event('dragstart', { bubbles: true, cancelable: true });
    await act(async () => figure().dispatchEvent(nativeDrag));
    expect(nativeDrag.defaultPrevented).toBe(true);
    await drag(992);
    await act(async () => root.unmount());
    root = createRoot(host);
    await render();
    expect(host.querySelector('[data-edge="right"]')).not.toBeNull();
    expect(figure()).toBeNull();
  });
});
