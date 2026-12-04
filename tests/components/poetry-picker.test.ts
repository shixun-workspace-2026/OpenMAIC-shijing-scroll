// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ start: vi.fn(), push: vi.fn(), capabilities: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('@/components/access-code-guard', () => ({ useAccessCodeGateOpen: () => true }));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/model-settings/capabilities', () => ({
  requireModelCapabilities: mocks.capabilities,
  courseGenerationUsable: () => true,
}));
vi.mock('@/lib/generation-run-client/start', () => ({ startClassicRun: mocks.start }));
vi.mock('@/lib/generation-run-client/api', () => ({
  RunApiError: class extends Error {},
  runApiErrorText: () => '',
}));

import { PoetryPicker } from '@/app/poems/poetry-picker';

const libraryPoem = {
  id: 'cp-111111111111111111111111',
  title: '静夜思',
  author: '李白',
  dynasty: '唐',
  genre: '诗',
  collection: '唐诗',
  preview: '床前明月光，疑是地上霜。',
  paragraphs: ['床前明月光，疑是地上霜。', '举头望明月，低头思故乡。'],
  original: {
    title: '靜夜思',
    author: '李白',
    paragraphs: ['牀前明月光，疑是地上霜。', '舉頭望明月，低頭思故鄉。'],
  },
  sourceUrl: 'https://github.com/chinese-poetry/chinese-poetry/blob/master/example.json',
};

describe('poem selection before generation', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.start.mockReset().mockResolvedValue({ id: 'run-test' });
    mocks.push.mockReset();
    mocks.capabilities.mockReset().mockResolvedValue({ known: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('id=')) return new Response(JSON.stringify({ poem: libraryPoem }));
        return new Response(
          JSON.stringify({
            poems: [libraryPoem],
            total: 1,
            libraryTotal: 389185,
            page: 1,
            pageSize: 12,
            collections: [{ name: '唐诗', count: 57603 }],
          }),
        );
      }),
    );
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(createElement(PoetryPicker)));
    await vi.waitFor(() => expect(host.textContent).toContain('静夜思'));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
  const button = (host: HTMLElement, text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
  const change = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    await act(async () => {
      const prototype =
        element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('does not start on arrival, search, or selection; only confirmation submits the chosen poem', async () => {
    expect(button(host, 'poetry.confirm').disabled).toBe(true);
    expect(mocks.capabilities).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
    await change(host.querySelector('input[type="search"]')!, '李白');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(button(host, '枫桥夜泊')).toBeUndefined();
    await act(async () => button(host, '静夜思').click());
    expect(host.querySelector('[aria-labelledby="selection-preview"]')!.textContent).toContain(
      '床前明月光',
    );
    expect(mocks.start).not.toHaveBeenCalled();
    await act(async () => {
      button(host, 'poetry.confirm').click();
      button(host, 'poetry.confirm').click();
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        customPoem: { title: '静夜思', author: '李白', text: libraryPoem.paragraphs.join('\n') },
      }),
    );
    expect(mocks.push).toHaveBeenCalledWith('/generation-preview?run=run-test');
  });

  it('shows a failed search with a retry instead of pretending the library is empty', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 503 }));
    await change(host.querySelector('input[type="search"]')!, '不存在');
    await vi.waitFor(() =>
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('poetry.searchError'),
    );
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('requires custom title and text, then submits the reviewed custom source', async () => {
    await act(async () => button(host, 'poetry.custom').click());
    expect(button(host, 'poetry.confirm').disabled).toBe(true);
    const inputs = host.querySelectorAll('input');
    await change(inputs[0], '山居秋暝');
    await change(inputs[1], '王维');
    await change(host.querySelector('textarea')!, '空山新雨后，天气晚来秋。');
    expect(mocks.start).not.toHaveBeenCalled();
    expect(button(host, 'poetry.confirm').disabled).toBe(false);
    await act(async () => button(host, 'poetry.confirm').click());
    expect(mocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        customPoem: { title: '山居秋暝', author: '王维', text: '空山新雨后，天气晚来秋。' },
      }),
    );
    expect(mocks.start.mock.calls[0][0]).not.toHaveProperty('poemId');
  });

  it('requires an explicit excerpt for a long chapter and preserves source-text switching', async () => {
    const longPoem = { ...libraryPoem, paragraphs: Array(40).fill('学而时习之，不亦说乎。') };
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ poem: longPoem })));
    await act(async () => button(host, '静夜思').click());
    expect(button(host, 'poetry.confirm').disabled).toBe(true);
    expect(mocks.start).not.toHaveBeenCalled();
    await act(async () => button(host, 'poetry.original').click());
    expect(host.textContent).toContain('牀前明月光');
    await change(host.querySelector('textarea')!, '学而时习之，不亦说乎。');
    expect(button(host, 'poetry.confirm').disabled).toBe(false);
    expect(mocks.start).not.toHaveBeenCalled();
  });
});
