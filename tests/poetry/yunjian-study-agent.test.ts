// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, apiSuccess } from '@/lib/server/api-response';

vi.mock('streamdown', () => ({
  defaultRemarkPlugins: {},
  Streamdown: ({ children }: { children: string }) => createElement('p', null, children),
}));
vi.mock('@/lib/hooks/use-draggable-offset', () => ({
  useDraggableOffset: () => ({ offset: { x: 0, y: 0 }, dragging: false, reset() {}, onPointerDown() {} }),
  computeAttachedPanelPosition: () => ({ left: 20, top: 20 }),
}));
vi.mock('@/components/poetry/ai-evidence-drawer', () => ({
  AiEvidenceDrawer: ({ evidence }: { evidence: { title: string }[] }) =>
    createElement('span', null, evidence.map(item => item.title).join('、')),
}));

import { YunjianStudyAgent } from '@/components/poetry/yunjian-study-agent';

describe('Yunjian biography and map reply contract', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
  });
  async function render(scene: 'biography' | 'map') {
    await act(async () => root.render(createElement(YunjianStudyAgent, {
      open: true, onClose() {}, scene, scopeKey: `test:${scene}`,
      roleSubtitle: '伴读', subjectLabel: '杜甫', contextText: `${scene}：杜甫当前资料`,
      greeting: '请提问', quickPrompts: ['解释当前资料'],
    })));
    await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 20)); });
  }
  async function ask() {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === '解释当前资料');
    expect(button).toBeDefined();
    await act(async () => button!.click());
  }
  it.each(['biography', 'map'] as const)('shows the actual API response in %s and preserves evidence and context', async scene => {
    vi.mocked(fetch).mockResolvedValue(apiSuccess({ text: '  杜甫此期经历的解读。  ', traceId: 'trace-test',
      model: 'test-model', evidence: [{ source: '馆藏', title: '参考原文', snippet: '原句' }] }));
    await render(scene);
    await ask();
    expect(document.querySelector('[role="log"]')?.textContent).toContain('杜甫此期经历的解读。');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(document.querySelector('[role="log"]')?.textContent).toContain('参考原文');
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.scene).toBe(scene);
    expect(body.context).toBe(`${scene}：杜甫当前资料`);
    const stored = JSON.parse(sessionStorage.getItem(`shijing.yunjian.study:test:${scene}`)!);
    expect(stored.at(-1)).toMatchObject({ role: 'assistant', content: '杜甫此期经历的解读。', traceId: 'trace-test' });
  });
  it('shows the server error and permits retry without recording a failed turn', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(apiError('MISSING_API_KEY', 401, '请先在设置中配置语言模型。'))
      .mockResolvedValueOnce(apiSuccess({ text: '重新提问成功。' }));
    await render('biography');
    await ask();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('请先在设置中配置语言模型。');
    expect(sessionStorage.getItem('shijing.yunjian.study:test:biography')).toBeNull();
    await ask();
    expect(document.querySelector('[role="log"]')?.textContent).toContain('重新提问成功。');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
  it('rejects a blank response without adding an empty assistant turn', async () => {
    vi.mocked(fetch).mockResolvedValue(apiSuccess({ text: '   ' }));
    await render('map');
    await ask();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('云间先生暂时未能回应');
    expect(sessionStorage.getItem('shijing.yunjian.study:test:map')).toBeNull();
  });
});
