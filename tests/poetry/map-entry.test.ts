// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChinaScrollMap3DProps } from '@/components/poetry/china-scroll-map-3d';

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  map: null as ChinaScrollMap3DProps | null,
  yunjian: null as { contextText: string; scopeKey: string } | null,
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => mocks.params }));
vi.mock('next/dynamic', () => ({
  default: (loader: () => unknown) => (props: ChinaScrollMap3DProps) => {
    if (String(loader).includes('yunjian-study-agent')) {
      mocks.yunjian = props as unknown as { contextText: string; scopeKey: string };
      return null;
    }
    if (!String(loader).includes('china-scroll-map-3d')) return null;
    mocks.map = props;
    return null;
  },
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('@/components/poetry/period-works', () => ({
  PeriodWorks: () => null,
  usePeriodWorks: () => ({ works: [], reload: vi.fn() }),
}));
vi.mock('@/components/poetry/motuan-companion', () => ({ MotuanCompanion: () => null }));
vi.mock('@/components/poetry/yunjian-study-agent', () => ({ YunjianStudyAgent: () => null }));
vi.mock('@/lib/hooks/use-draggable-offset', () => ({
  useDraggableOffset: () => ({
    offset: { x: 0, y: 0 },
    dragging: false,
    reset() {},
    onPointerDown() {},
  }),
}));

import { PoetryMapStudio } from '@/app/map/poetry-map-studio';
import { FEATURED_GEO_POEMS, POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';

describe('map entry framing', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: vi.fn(function(this: HTMLElement, options: ScrollToOptions | number, y?: number) {
        this.scrollTop = typeof options === 'number' ? y ?? 0 : options.top ?? this.scrollTop;
      }),
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ items: [], poems: [] }) })),
    );
    mocks.params = new URLSearchParams();
    mocks.map = null;
    mocks.yunjian = null;
    sessionStorage.clear();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const render = async () => {
    await act(async () => root.render(createElement(PoetryMapStudio)));
  };

  it('issues a new focus request only when a landmark is explicitly selected again', async () => {
    await render();
    const caishi = POETRY_GEO_LANDMARKS.find(place => place.id === 'caishi-niuzhu')!;
    await act(async () => mocks.map?.onSelectStarLandmark?.(caishi));
    const request = mocks.map?.traceFocusRequest;
    expect(mocks.map?.traceTarget?.id).toBe(caishi.id);
    await render();
    expect(mocks.map?.traceFocusRequest).toBe(request);
    await act(async () => mocks.map?.onSelectStarLandmark?.(caishi));
    expect(mocks.map?.traceFocusRequest).toBe((request ?? 0) + 1);
  });

  const openProvince = async () => {
    await render();
    await act(async () => mocks.map?.onSelectProvince?.('江苏省'));
  };

  it.each(['poem', 'poet'])('preserves the existing %s mode when opening a province', async (mode) => {
    if (mode === 'poet') mocks.params.set('mode', 'poet');
    await render();
    expect(mocks.map?.preferProvinceSelection).toBe(true);
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="舆图模式切换"] [role="tab"]')];
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['以诗寻地', '诗人行迹', '寻地览胜']);
    const activeTab = tabs[mode === 'poem' ? 0 : 1];
    await act(async () => mocks.map?.onSelectProvince?.('江苏省'));
    expect(activeTab.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('[aria-label="江苏省诗词景点"]')).not.toBeNull();
    const search = host.querySelector(`[aria-label="${mode === 'poem' ? '输入诗句或诗名查找地理' : '输入诗人姓名查看一生行迹'}"]`);
    expect(search?.closest('form')).not.toBeNull();
    await act(async () => activeTab.click());
    expect(mocks.map?.traceRegion).toBeUndefined();
    expect(host.querySelector('[aria-label="省域诗词与景点"]')).toBeNull();
    if (mode === 'poet') expect(mocks.map?.journey).toBeDefined();
    else expect(mocks.map?.poemFocus?.mode).toBe('country');
  });

  it('opens province bounds instead of substituting the first landmark coordinates', async () => {
    await openProvince();
    expect(mocks.map?.traceRegion).toBe('江苏省');
    expect(mocks.map?.traceTarget).toBeNull();
    expect(mocks.map?.selectedProvince).toBe('江苏省');
    expect(mocks.map?.preferProvinceSelection).toBe(true);
    expect(mocks.map?.journey).toBeUndefined();
    expect(host.querySelector('[aria-label="江苏省诗词景点"]')).not.toBeNull();
    expect(mocks.yunjian?.scopeKey).toBe('map:province:江苏省');
    expect(mocks.yunjian?.contextText).toContain('江苏省 · 诗词与山水');
  });

  it.each(['poem', 'poet'])('returns from a scenic landmark to the same province and reading position (from %s)', async (mode) => {
    if (mode === 'poet') mocks.params.set('mode', 'poet');
    await openProvince();
    const panel = host.querySelector('[aria-label="省域诗词与景点"]')!;
    const scrollBody = panel.parentElement!.parentElement!;
    scrollBody.scrollTop = 238;
    const place = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="江苏省诗词景点"] button')]
      .find((button) => button.textContent?.includes('寒山寺'))!;
    await act(async () => place.click());
    expect(mocks.map?.traceTarget?.id).toBe('hanshan-temple');
    expect(mocks.map?.traceTarget?.lng).toBeCloseTo(120.57, 2);
    expect(mocks.map?.traceTarget?.lat).toBeCloseTo(31.31, 2);
    expect(mocks.map?.traceRegion).toBeUndefined();
    const back = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '返回江苏省')!;
    await act(async () => back.click());
    expect(mocks.map?.traceRegion).toBe('江苏省');
    expect(mocks.map?.traceTarget).toBeNull();
    expect(scrollBody.scrollTop).toBe(238);
  });

  it('opens a province poem and keeps a route back to the province overview', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => ({
      ok: true,
      json: async () => String(input).includes('/province?') ? {
        province: '江苏省', photos: {}, nextOffset: null,
        poems: [{ id: 'cp-' + 'a'.repeat(24), title: '枫桥夜泊', author: '张继', dynasty: '唐', collection: '唐诗', preview: '月落乌啼霜满天，江枫渔火对愁眠。', placeId: 'hanshan-temple', placeName: '寒山寺', matchedPhrase: '寒山寺' }],
      } : String(input) === '/api/poetry/geography' ? { analysis: FEATURED_GEO_POEMS[0] } : { items: [], poems: [] },
    } as Response));
    await openProvince();
    const poem = host.querySelector<HTMLButtonElement>('[aria-label="江苏省相关诗词"] button')!;
    expect(poem.textContent).toContain('枫桥夜泊');
    const scrollBody = host.querySelector('[aria-label="省域诗词与景点"]')!.parentElement!.parentElement!;
    scrollBody.scrollTop = 610;
    await act(async () => poem.click());
    expect(host.textContent).toContain('返回江苏省');
    expect(mocks.map?.traceRegion).toBeUndefined();
    const back = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '返回江苏省')!;
    await act(async () => back.click());
    expect(mocks.map?.traceRegion).toBe('江苏省');
    expect(host.querySelector('[aria-label="江苏省相关诗词"]')?.textContent).toContain('枫桥夜泊');
    expect(scrollBody.scrollTop).toBe(610);
  });

  it('uses the existing map reset control to leave provincial focus', async () => {
    await openProvince();
    await act(async () => mocks.map?.onResetView?.());
    expect(mocks.map?.traceRegion).toBeUndefined();
    expect(mocks.map?.selectedProvince).toBeUndefined();
    expect(mocks.map?.poemFocus?.mode).toBe('country');
    expect(host.querySelector('[aria-label="省域诗词与景点"]')?.textContent).toContain('点击地图上的省份');
  });

  it('ignores a late poem analysis after returning to the province overview', async () => {
    let finishAnalysis!: (response: Response) => void;
    const pendingAnalysis = new Promise<Response>((resolve) => { finishAnalysis = resolve; });
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input) === '/api/poetry/geography') return pendingAnalysis;
      return { ok: true, json: async () => String(input).includes('/province?') ? {
        province: '江苏省', photos: {}, nextOffset: null,
        poems: [{ id: 'cp-' + 'b'.repeat(24), title: '金陵别友', author: '测试诗人', dynasty: '唐', collection: '唐诗', preview: '金陵城外送君行。', placeId: 'jinling-nanjing', placeName: '金陵', matchedPhrase: '金陵' }],
      } : { items: [], poems: [] } } as Response;
    });
    await openProvince();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="江苏省相关诗词"] button')!.click());
    const back = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '返回江苏省')!;
    await act(async () => back.click());
    await act(async () => finishAnalysis({ ok: true, json: async () => ({ analysis: FEATURED_GEO_POEMS[0] }) } as Response));
    expect(mocks.map?.traceRegion).toBe('江苏省');
    expect(mocks.map?.poemFocus?.key).toBe('province:江苏省');
    expect(host.querySelector('[aria-label="江苏省相关诗词"]')?.textContent).toContain('金陵别友');
  });

  it('opens a shared city with its own target and a return link to chat', async () => {
    mocks.params = new URLSearchParams({ source: 'share', bioPlace: '惠州', from: '/plaza/chat' });
    await render();
    expect(mocks.map?.traceTarget).toMatchObject({ lng: 114.42, lat: 23.11 });
    expect(host.textContent).toContain('惠州');
    expect(host.querySelector('a[href="/plaza/chat"]')?.textContent).toContain('返回诗友雅集');
  });

  it('keeps an unlocated shared place visible with an explicit location note', async () => {
    mocks.params = new URLSearchParams({ source: 'share', bioPlace: '未考证的古渡' });
    await render();
    expect(host.textContent).toContain('未考证的古渡');
    expect(host.textContent).toContain('具体位置待核实');
  });

  it('focuses a shared poet period instead of opening the life overview', async () => {
    mocks.params = new URLSearchParams({ source: 'share', mode: 'poet', poet: '李白', dynasty: '唐', stop: 'libai-yongwang' });
    await render();
    expect(mocks.map?.selectedPlaceId).toBe('libai-yongwang');
    expect(mocks.map?.journey?.overview).toBe(false);
  });

  it('opens a plain /map in the country panorama on a fresh visit', async () => {
    await render();
    expect(mocks.map?.poemFocus?.mode).toBe('country');
    expect(mocks.map?.selectedPlaceId).toBeNull();
    expect(mocks.map?.traceTarget).toBeNull();
  });

  it.each([
    ['EdgeTop', 1200, 125, 1200, 77, 1168, 12, 416, 768],
    ['EdgeBottom', 1200, 845, 1200, 1500, 1168, 60, 416, 1128],
    ['EdgeLeft', 1168, 400, 0, 400, 12, 60, 1572, 720],
    ['EdgeRight', 1584, 400, 1800, 400, 1168, 60, 420, 720],
    ['CornerNW', 1168, 125, 0, 0, 12, 12, 1572, 768],
    ['CornerNE', 1584, 125, 1800, 0, 1168, 12, 420, 768],
    ['CornerSW', 1168, 845, 0, 1500, 12, 60, 1572, 1128],
    ['CornerSE', 1584, 845, 1800, 1500, 1168, 60, 420, 1128],
  ])('resizes %s within map bounds while anchoring the opposite edges', async (
    handle, x, y, nextX, nextY, left, top, width, height,
  ) => {
    await render();
    const drawer = host.querySelector<HTMLElement>('aside[aria-label="诗中地理详情与景色"]')!;
    vi.spyOn(drawer.parentElement!, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 65, 1600, 1200),
    );
    vi.spyOn(drawer, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(1168, 125, 416, 720),
    );
    await act(async () => {
      drawer.querySelector(`[class*="drawerResize${handle}"]`)!.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: Number(x), clientY: Number(y) }),
      );
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: Number(nextX), clientY: Number(nextY) }));
      window.dispatchEvent(new MouseEvent('pointerup'));
    });
    expect(drawer.style.left).toBe(`${left}px`);
    expect(drawer.style.top).toBe(`${top}px`);
    expect(drawer.style.width).toBe(`${width}px`);
    expect(drawer.style.height).toBe(`${height}px`);

    const geometry = () => ['left', 'top', 'width', 'height', 'right', 'bottom', 'transform']
      .map((property) => drawer.style.getPropertyValue(property));
    const originalStyle = geometry();
    const scrollBody = drawer.querySelector<HTMLElement>('[class*="drawerScrollBody"]')!;
    scrollBody.scrollTop = 300;
    await act(async () => drawer.querySelector<HTMLButtonElement>('[aria-label="最大化详情卡"]')!.click());
    expect(drawer.dataset.maximized).toBe('true');
    expect(drawer.style.width).toBe('');
    expect(drawer.querySelector('[aria-label="收起侧栏全屏赏图"]')).not.toBeNull();
    await act(async () => drawer.querySelector<HTMLButtonElement>('[aria-label="还原详情卡"]')!.click());
    expect(drawer.dataset.maximized).toBe('false');
    expect(geometry()).toEqual(originalStyle);
    expect(drawer.querySelector('[class*="drawerScrollBody"]')).toBe(scrollBody);
    expect(scrollBody.scrollTop).toBe(300);
  });

  it('restores the previous map state on refresh when sessionStorage has a saved snapshot', async () => {
    const getEntriesSpy = vi
      .spyOn(window.performance, 'getEntriesByType')
      .mockReturnValue([
        { type: 'reload', name: 'http://localhost:3000/map' } as PerformanceNavigationTiming,
      ]);
    sessionStorage.setItem(
      'shijing.map.studioState.v2',
      JSON.stringify({
        version: 2,
        mapMode: 'poem',
        rawAnalysis: FEATURED_GEO_POEMS[0],
        queryInput: '枫桥夜泊',
        selectedPlaceId: 'gusu-suzhou',
        activeVerseIdx: 2,
        mapVerseIdx: 2,
        poemFocus: { kind: 'place', placeId: 'gusu-suzhou' },
        selectedRegionId: 'jiangnan',
        traceCard: {
          id: 'gusu-suzhou',
          name: '姑苏城',
          lng: 120.5853,
          lat: 31.2989,
          sceneryTheme: 'jiangnan',
          category: 'city',
        },
      }),
    );
    await render();
    expect(mocks.map?.poemFocus?.mode).toBe('place');
    expect(mocks.map?.selectedPlaceId).toBe('gusu-suzhou');
    expect(mocks.map?.traceTarget?.id).toBe('gusu-suzhou');
    expect(mocks.map?.selectedRegionId).toBe('jiangnan');
    getEntriesSpy.mockRestore();
  });

  it('opens bare /map in the country panorama on direct navigation even when sessionStorage holds a prior landmark', async () => {
    const getEntriesSpy = vi
      .spyOn(window.performance, 'getEntriesByType')
      .mockReturnValue([
        { type: 'navigate', name: 'http://localhost:3000/map' } as PerformanceNavigationTiming,
      ]);
    sessionStorage.setItem(
      'shijing.map.studioState.v2',
      JSON.stringify({
        version: 2,
        mapMode: 'poem',
        rawAnalysis: FEATURED_GEO_POEMS[0],
        queryInput: '枫桥夜泊',
        selectedPlaceId: 'hanshan-temple',
        activeVerseIdx: 2,
        mapVerseIdx: 2,
        poemFocus: { kind: 'place', placeId: 'hanshan-temple' },
        traceCard: {
          id: 'hanshan-temple',
          name: '寒山寺',
          lng: 120.568,
          lat: 31.3106,
          sceneryTheme: 'jiangnan',
          category: 'landmark',
        },
      }),
    );
    await render();
    expect(mocks.map?.poemFocus?.mode).toBe('country');
    expect(mocks.map?.selectedPlaceId).toBeNull();
    expect(mocks.map?.traceTarget).toBeNull();
    getEntriesSpy.mockRestore();
  });

  it('still honors a classroom verse link', async () => {
    mocks.params = new URLSearchParams({
      q: '枫桥夜泊',
      verse: '姑苏城外寒山寺，',
      source: 'poem',
    });
    await render();
    expect(mocks.map?.poemFocus?.mode).toBe('verse');
    expect(mocks.map?.poemFocus?.fitPlaceIds).toContain('hanshan-temple');
    expect(vi.mocked(fetch).mock.calls.some(([url]) =>
      String(url) === `/api/poetry/geography?place=${encodeURIComponent('寒山寺')}`,
    )).toBe(true);
    expect(host.textContent).toContain('暂未收录「寒山寺」的相关诗词。');
    expect(host.textContent).not.toContain('点击地图任意省份或地标');
  });

  it('loads related poems for a classroom whole-poem link without changing the camera mode', async () => {
    mocks.params = new URLSearchParams({ q: '枫桥夜泊', title: '枫桥夜泊', source: 'poem' });
    vi.mocked(fetch).mockImplementation(async (url) => ({
      ok: true,
      json: async () => String(url).includes('/geography?place=')
        ? { poems: [{ id: 'related-hanshan', title: '寒山寺题咏', author: '测试作者', preview: '寒山寺钟声' }] }
        : { items: [] },
    }) as Response);
    await render();
    expect(mocks.map?.poemFocus?.mode).toBe('overview');
    expect(host.textContent).toContain('寒山寺相关诗词');
    expect(host.textContent).toContain('寒山寺题咏');
  });

  it('distinguishes a failed lookup from an empty library and permits retry', async () => {
    mocks.params = new URLSearchParams({ q: '枫桥夜泊', verse: '姑苏城外寒山寺，' });
    let failed = true;
    vi.mocked(fetch).mockImplementation(async (url) => ({
      ok: !String(url).includes('/geography?place=') || !failed,
      json: async () => ({ items: [], poems: [] }),
    }) as Response);
    await render();
    expect(host.textContent).toContain('未能加载「寒山寺」的相关诗词。');
    expect(host.textContent).not.toContain('暂未收录');
    failed = false;
    await act(async () => host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
    expect(host.textContent).toContain('暂未收录「寒山寺」的相关诗词。');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('clears old results and ignores delayed responses after switching places', async () => {
    mocks.params = new URLSearchParams({ q: '枫桥夜泊', verse: '姑苏城外寒山寺，' });
    const requests: Array<{ signal: AbortSignal; resolve: (response: Response) => void }> = [];
    vi.mocked(fetch).mockImplementation(async (url, options) => {
      if (String(url).includes('/geography?place=')) {
        return new Promise<Response>((resolve) => requests.push({ signal: options!.signal as AbortSignal, resolve }));
      }
      return { ok: true, json: async () => ({ items: [], photos: [] }) } as Response;
    });
    await render();
    expect(host.textContent).toContain('正在检索「寒山寺」相关诗词');
    await act(async () => mocks.map!.onSelectPlace('gusu-suzhou'));
    expect(requests[0].signal.aborted).toBe(true);
    expect(host.textContent).toContain('正在检索「姑苏城」相关诗词');
    const response = (title: string) => ({ ok: true, json: async () => ({
      poems: [{ id: title, title, author: '测试作者', preview: title }],
    }) }) as Response;
    await act(async () => requests.at(-1)!.resolve(response('姑苏新结果')));
    expect(host.textContent).toContain('姑苏新结果');
    await act(async () => requests[0].resolve(response('寒山寺过期结果')));
    expect(host.textContent).not.toContain('寒山寺过期结果');
    await act(async () => mocks.map!.onSelectPlace('hanshan-temple'));
    expect(host.textContent).not.toContain('姑苏新结果');
    expect(host.textContent).toContain('正在检索「寒山寺」相关诗词');
  });

  it('still honors a specific landmark link', async () => {
    mocks.params = new URLSearchParams({ place: 'hanshan-temple' });
    await render();
    expect(mocks.map?.traceTarget?.id).toBe('hanshan-temple');
  });
  it('adds a biography location absent from the preset map using its nearby reference', async () => {
    mocks.params = new URLSearchParams({ source: 'biography', bioAuthor: '欧阳修',
      dynasty: '宋', bioPlace: '醉翁亭', excerpt: '游醉翁亭。' });
    await render();
    expect(mocks.map?.traceTarget?.name).toBe('醉翁亭');
    expect(mocks.map?.traceTarget?.lng).toBeCloseTo(118.2735, 3);
    expect(host.textContent).toContain('附近参考');
    expect(host.textContent).toContain('滁州琅琊山');
  });

  it('keeps a classroom supplement absent from the original poem', async () => {
    mocks.params = new URLSearchParams({ q: '枫桥夜泊', place: 'luoyang', source: 'lecture',
      excerpt: '课堂补充：洛阳是唐代东都。', from: '/classroom/test' });
    await render();
    expect(mocks.map?.places.some(place => place.id === 'lecture-luoyang')).toBe(true);
    expect(mocks.map?.selectedPlaceId).toBe('lecture-luoyang');
    expect(host.textContent).toContain('洛阳');
  });

  it('loads a poemId-only target and gives a legacy work link priority over poet mode', async () => {
    const analysis = { ...FEATURED_GEO_POEMS[1], poem: { ...FEATURED_GEO_POEMS[1].poem, id: 'test-poem-id' } };
    vi.mocked(fetch).mockImplementation(async (_url, options) => ({ ok: true, json: async () =>
      options?.method === 'POST' ? { analysis } : { items: [], poems: [] } }) as Response);
    mocks.params = new URLSearchParams({ poemId: 'test-poem-id', mode: 'poet', poet: '杜甫',
      stop: 'dufu-2-changan', autoplay: '1' });
    await render();
    const posts = vi.mocked(fetch).mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posts.length).toBeGreaterThan(0);
    expect(JSON.parse(String(posts[0][1]?.body)).poemId).toBe('test-poem-id');
    expect(mocks.map?.poemFocus).toBeDefined();
    expect(mocks.map?.selectedPlaceId).not.toBe('dufu-2-changan');
  });

  it('still honors a biography period link', async () => {
    mocks.params = new URLSearchParams({
      source: 'biography',
      bioAuthor: '杜甫',
      dynasty: '唐',
      mode: 'poet',
      poet: '杜甫',
      stop: 'dufu-2-changan',
    });
    await render();
    expect(mocks.map?.selectedPlaceId).toBe('dufu-2-changan');
    expect(mocks.map?.journey?.overview).toBe(false);
    expect(mocks.map?.poemFocus).toBeUndefined();
  });

  it('opens the Yongwang biography event at Xunyang, keeping Jiangling as a separate place link', async () => {
    mocks.params = new URLSearchParams({ source: 'biography', mode: 'poet', poet: '李白',
      bioAuthor: '李白', dynasty: '唐', relation: '生平事件', stop: 'libai-yongwang' });
    await render();
    expect(mocks.map?.selectedPlaceId).toBe('libai-yongwang');
    expect(mocks.map?.journey?.overview).toBe(false);
    expect(mocks.map?.places.find((place) => place.id === 'libai-yongwang')?.modernName)
      .toBe('江西省九江市一带');
    expect(mocks.map?.traceTarget).toBeNull();
  });

  it('opens the lifetime journey link in overview and allows switching to a single stop', async () => {
    mocks.params = new URLSearchParams({ mode: 'poet', poet: '杜甫', journey: 'overview' });
    await render();
    expect(mocks.map?.journey?.overview).toBe(true);
    expect(mocks.map?.journey?.showAll).toBe(true);
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-pressed][title*="总路线"]');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => toggle!.click());
    expect(mocks.map?.journey?.overview).toBe(false);
  });

  it('keeps ordinary poet entries at the first stop', async () => {
    mocks.params = new URLSearchParams({ mode: 'poet', poet: '杜甫' });
    await render();
    expect(mocks.map?.journey?.overview).toBe(false);
    expect(mocks.map?.journey?.activeIndex).toBe(0);
  });

  it('preserves overview after loading an uncurated poet itinerary', async () => {
    const itinerary = { ...findPoetItinerary('杜甫')!, id: 'test-poet', name: '测试诗人' };
    const analysis = itineraryToGeographyAnalysis(itinerary);
    vi.mocked(fetch).mockImplementation(async (url) => ({
      ok: true,
      json: async () =>
        String(url).startsWith('/api/poetry/itinerary?')
          ? { itinerary, analysis }
          : { items: [], poems: [] },
    }) as Response);
    mocks.params = new URLSearchParams({ mode: 'poet', poet: itinerary.name, journey: 'overview' });
    await render();
    expect(mocks.map?.places).toEqual(analysis.places);
    expect(mocks.map?.journey?.overview).toBe(true);
    expect(mocks.map?.journey?.showAll).toBe(true);
  });
});
