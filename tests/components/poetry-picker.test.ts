// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readLibraryFilters } from '@/lib/poetry/library-filters';

const mocks = vi.hoisted(() => ({ start: vi.fn(), push: vi.fn(), prefetch: vi.fn(), capabilities: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, prefetch: mocks.prefetch }) }));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('@/components/access-code-guard', () => ({ useAccessCodeGateOpen: () => true }));
vi.mock('@/components/poetry/auth-menu', () => ({
  ShijingAuthMenu: ({ triggerLabel }: { triggerLabel?: string }) =>
    createElement('button', { type: 'button' }, triggerLabel ?? '登录'),
}));
vi.mock('@/components/poetry/motuan-companion', () => ({ MotuanCompanion: () => null }));
vi.mock('@/components/poetry/sample-classroom-button', () => ({
  SampleClassroomButton: ({ label }: { label: string }) => createElement('button', null, label),
}));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/model-settings/capabilities', () => ({
  requireModelCapabilities: mocks.capabilities,
  courseGenerationUsable: ({ usable }: { usable?: boolean }) => usable !== false,
}));
vi.mock('@/lib/generation-run-client/start', () => ({ startClassicRun: mocks.start }));
vi.mock('@/lib/generation-run-client/api', () => ({
  RunApiError: class extends Error {},
  runApiErrorText: () => '',
}));

import { PoetryPicker } from '@/app/poems/poetry-picker';
import { useShijingAuth } from '@/lib/store/shijing-auth';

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

function reply(url: string, poem = libraryPoem) {
  if (url.includes('id=')) return new Response(JSON.stringify({ poem }));
  return new Response(JSON.stringify({
    poems: [poem],
    total: 1,
    libraryTotal: 389020,
    page: 1,
    pageSize: 12,
    collections: [{ name: '唐诗', count: 57603 }],
  }));
}

describe('poem selection before generation', () => {
  let host: HTMLDivElement;
  let root: Root;
  const initial = {
    query: '',
    collection: '',
    page: 1,
    poemId: '',
    missed: '',
    manual: false,
    sourceText: false,
    advanced: false,
    filters: readLibraryFilters(() => undefined),
  };
  const facets = { dynasties: ['唐'], genres: ['诗'] };

  function button(text: string) {
    const element = [...host.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === text,
    );
    if (!element) throw new Error('Missing button: ' + text);
    return element;
  }
  const click = (name: string) => act(async () => button(name).click());
  async function change(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
    await act(async () => {
      const prototype =
        element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  async function mount() {
    await act(async () => root.render(createElement(PoetryPicker, { initial, facets })));
    await vi.waitFor(() =>
      expect(host.querySelector('#picker-reading h3')?.textContent).toBe('静夜思'),
    );
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.start.mockReset().mockResolvedValue({ id: 'run-test' });
    mocks.push.mockReset();
    mocks.capabilities.mockReset().mockResolvedValue({ usable: true });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => reply(url)));
    history.replaceState(null, '', '/poems');
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });

  afterEach(async () => {
    useShijingAuth.setState({ loaded: false, mode: 'guest', user: null, ownerId: null });
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it('keeps the create button visible for guests and prompts login + Fengqiao sample on click', async () => {
    useShijingAuth.setState({ loaded: true, mode: 'guest', user: null, ownerId: 'anon:guest' });
    await mount();
    expect(button('用此版本生成课堂')).toBeDefined();
    await click('用此版本生成课堂');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('请先登录账号');
    expect(button('立即登录 / 注册')).toBeDefined();
    expect(button('体验《枫桥夜泊》样课')).toBeDefined();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('renders SSR-hydrated initialResult and initialPoem on first paint without refetching', async () => {
    const initialResult = {
      poems: [libraryPoem],
      total: 1,
      libraryTotal: 805199,
      page: 1,
      pageSize: 12,
      collections: [{ name: '唐诗', count: 57603 }],
    };
    await act(async () =>
      root.render(
        createElement(PoetryPicker, {
          initial,
          facets,
          initialResult,
          initialPoem: libraryPoem,
        }),
      ),
    );
    expect(host.querySelector('#picker-reading h3')?.textContent).toBe('静夜思');
    expect(host.querySelector('#picker-reading')?.textContent).toContain('床前明月光');
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('starts only after confirmation and prevents duplicate submissions', async () => {
    await mount();
    expect(mocks.start).not.toHaveBeenCalled();
    await change(host.querySelector('input[type="search"]')!, '李白');
    await click('搜索');
    expect(vi.mocked(fetch).mock.calls.some(([url]) =>
      String(url).includes('q=' + encodeURIComponent('李白')),
    )).toBe(true);
    await vi.waitFor(() =>
      expect(host.querySelector('#picker-reading')?.textContent).toContain('床前明月光'),
    );
    expect(mocks.capabilities).not.toHaveBeenCalled();
    await act(async () => {
      button('用此版本生成课堂').click();
      button('用此版本生成课堂').click();
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({
      customPoem: { title: '静夜思', author: '李白', text: libraryPoem.paragraphs.join('\n') },
    }));
    expect(mocks.push).toHaveBeenCalledWith('/generation-preview?run=run-test');
  });

  it('recovers from a failed search without treating it as an empty catalogue', async () => {
    await mount();
    vi.mocked(fetch).mockRejectedValueOnce(new DOMException('Request timed out', 'AbortError'));
    await change(host.querySelector('input[type="search"]')!, '不存在');
    await click('搜索');
    await vi.waitFor(() =>
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('诗库暂时无法读取'),
    );
    await click('重试检索');
    await vi.waitFor(() =>
      expect(host.querySelector('#picker-reading h3')?.textContent).toBe('静夜思'),
    );
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('requires a title and text before submitting a manual source', async () => {
    await mount();
    await click('手动录入');
    expect(button('用录入原文生成课堂').disabled).toBe(true);
    const inputs = host.querySelectorAll<HTMLInputElement>('#picker-library input');
    await change(inputs[0], '山居秋暝');
    await change(inputs[1], '王维');
    await change(host.querySelector('textarea')!, '空山新雨后，天气晚来秋。');
    expect(mocks.start).not.toHaveBeenCalled();
    expect(button('用录入原文生成课堂').disabled).toBe(false);
    await click('用录入原文生成课堂');
    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({
      customPoem: { title: '山居秋暝', author: '王维', text: '空山新雨后，天气晚来秋。' },
    }));
    expect(mocks.start.mock.calls[0][0]).not.toHaveProperty('poemId');
  });

  it('requires an explicit excerpt and preserves source-text switching', async () => {
    const longPoem = {
      ...libraryPoem,
      paragraphs: [...libraryPoem.paragraphs, ...Array(38).fill('学而时习之，不亦说乎。')],
      original: {
        ...libraryPoem.original,
        paragraphs: [...libraryPoem.original.paragraphs, ...Array(38).fill('學而時習之，不亦說乎。')],
      },
    };
    vi.mocked(fetch).mockImplementation(async (url) => reply(String(url), longPoem));
    await mount();
    expect(button('按摘录生成课堂').disabled).toBe(true);
    await click('底本文字');
    expect(host.querySelector('#picker-reading')?.textContent).toContain('牀前明月光');
    await change(host.querySelector('textarea')!, '學而時習之，不亦說乎。');
    expect(button('按摘录生成课堂').disabled).toBe(false);
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('offers the existing sample when the generation model is unavailable', async () => {
    await mount();
    mocks.capabilities.mockResolvedValue({ usable: false });
    await click('用此版本生成课堂');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('课堂生成模型');
    expect(button('体验《枫桥夜泊》样课')).toBeDefined();
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('supports inline multi-turn semantic follow-up refinement inside the main directory', async () => {
    const farewellPoem = {
      ...libraryPoem,
      id: 'cp-222222222222222222222222',
      title: '送元二使安西',
      author: '王维',
      preview: '渭城朝雨浥轻尘，客舍青青柳色新。',
      paragraphs: ['渭城朝雨浥轻尘，客舍青青柳色新。', '劝君更尽一杯酒，西出阳关无故人。'],
      semanticReason: '雨中送别友人的怅惘名篇',
    };
    vi.mocked(fetch).mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('id=')) return new Response(JSON.stringify({ poem: farewellPoem }));
      const hasRain = target.includes(encodeURIComponent('带雨雪意象'));
      return new Response(
        JSON.stringify({
          poems: [farewellPoem],
          total: 1,
          libraryTotal: 389020,
          page: 1,
          pageSize: 12,
          collections: [{ name: '唐诗', count: 57603 }],
          semantic: {
            mode: 'semantic',
            intent: 'theme',
            summary: hasRain ? '唐代带雨雪意象的悲伤送别诗' : '唐代悲伤送别主题诗词',
            suggestedFollowups: ['带雨雪意象', '换成宋词'],
          },
        }),
      );
    });

    await act(async () =>
      root.render(
        createElement(PoetryPicker, {
          initial: { ...initial, query: '描写送别、很悲伤的唐诗' },
          facets,
        }),
      ),
    );
    await vi.waitFor(() =>
      expect(host.textContent).toContain('唐代悲伤送别主题诗词'),
    );
    expect(host.textContent).toContain('雨中送别友人的怅惘名篇');

    const followupInput = host.querySelector<HTMLInputElement>(
      'input[aria-label="继续补充寻诗要求"]',
    );
    expect(followupInput).toBeTruthy();
    await change(followupInput!, '带雨雪意象');
    await click('细化寻诗');

    await vi.waitFor(() =>
      expect(host.textContent).toContain('唐代带雨雪意象的悲伤送别诗'),
    );
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) =>
        String(url).includes('followup=' + encodeURIComponent('带雨雪意象')),
      ),
    ).toBe(true);
    expect(host.textContent).toContain('补充：带雨雪意象');

    const removeBtn = host.querySelector<HTMLButtonElement>('button[aria-label="移除条件 带雨雪意象"]');
    expect(removeBtn).toBeTruthy();
    await act(async () => removeBtn!.click());
    await vi.waitFor(() =>
      expect(host.textContent).toContain('唐代悲伤送别主题诗词'),
    );
  });
});
