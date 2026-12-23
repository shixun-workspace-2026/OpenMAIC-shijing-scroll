// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  ChinaScrollMap3D,
  type ChinaScrollMap3DProps,
} from '@/components/poetry/china-scroll-map-3d';
import { FEATURED_GEO_POEMS } from '@/lib/poetry/geo-gazetteer';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { buildMapJourney } from '@/lib/poetry/map-exploration';

const frames = vi.hoisted(() => ({ camera: null as unknown }));

// Keep the real scene, camera, controls and focus effects. Stub only GPU rendering and assets.
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement('canvas');
      setPixelRatio() {}
      setSize() {}
      dispose() {}
      render(_scene: unknown, camera: unknown) {
        frames.camera = camera;
      }
    },
    ImageLoader: class {
      async loadAsync() {
        return document.createElement('img');
      }
    },
  };
});
vi.mock('@/components/poetry/poetry-terrain', async () => {
  const { Group } = await import('three');
  return {
    createTerrainLayer: () => ({
      group: new Group(),
      update() {},
      drawRegions() {},
      tint() {},
      draw() {},
      dispose() {},
    }),
  };
});
vi.mock('@/lib/poetry/terrain-height', () => ({
  decodeTerrain: () => ({ at: () => 0, metres: () => 0 }),
  decodeTerrainContext: () => ({}),
}));

const province = (name: string, west: number, south: number, east: number, north: number) => ({
  type: 'Feature',
  properties: { name, center: [(west + east) / 2, (south + north) / 2] },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  },
});
const geo = {
  type: 'FeatureCollection',
  features: [province('四川省', 98, 26, 108, 34), province('浙江省', 118, 27, 123, 32)],
};
const places = FEATURED_GEO_POEMS[0].places;
const itinerary = findPoetItinerary('杜甫')!;
const periodAnalysis = itineraryToGeographyAnalysis(itinerary);
const periodProps = (index: number): Partial<ChinaScrollMap3DProps> => ({
  places: periodAnalysis.places,
  routes: periodAnalysis.routes,
  selectedPlaceId: itinerary.stops[index].id,
  journey: { ...buildMapJourney(itinerary, itinerary.stops[index].id), singleSegment: true },
});
const poemFocus = {
  key: 'default-poem:1',
  mode: 'overview' as const,
  fitPlaceIds: places.map((place) => place.id),
  highlightedPlaceIds: [],
  activeRouteKeys: [],
};

describe('map focus on arrival from biography', () => {
  let host: HTMLDivElement;
  let root: Root;
  let frameCallbacks: Map<number, FrameRequestCallback>;
  let frameId: number;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () => (url.includes('china-water') ? { rivers: [], lakes: [] } : geo),
        arrayBuffer: async () => new ArrayBuffer(0),
      })),
    );
    frameCallbacks = new Map();
    frameId = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frameCallbacks.set(++frameId, callback);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frameCallbacks.delete(id));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    frames.camera = null;
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const render = async (props: Partial<ChinaScrollMap3DProps>, strict = false) => {
    const map = createElement(ChinaScrollMap3D, {
      places,
      routes: [],
      selectedPlaceId: places[0].id,
      onSelectPlace() {},
      ...props,
    });
    await act(async () => root.render(strict ? createElement(StrictMode, null, map) : map));
    expect(host.querySelector('canvas')).not.toBeNull();
    await tick();
  };
  const tick = async () => {
    await act(async () => {
      const callbacks = [...frameCallbacks.values()];
      frameCallbacks.clear();
      callbacks.forEach((callback) => callback(performance.now()));
    });
  };
  const cameraPosition = () => (frames.camera as THREE.PerspectiveCamera).position.clone();
  const clickFocus = async () => {
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="聚焦当前诗词地点"]')!.click();
    });
    await tick();
  };

  it.each([false, true])(
    'keeps country framing through initial poem data updates (strict=%s)',
    async (strict) => {
      const countryFocus = { ...poemFocus, mode: 'country' as const };
      await render({ poemFocus: countryFocus, selectedPlaceId: null }, strict);
      const panorama = cameraPosition();
      await render(
        { poemFocus: { ...countryFocus, key: 'default-poem:2' }, selectedPlaceId: null },
        strict,
      );
      expect(cameraPosition().distanceTo(panorama)).toBeLessThan(0.001);
      await act(async () =>
        host.querySelector<HTMLButtonElement>('[aria-label="复位 3D 视角"]')!.click(),
      );
      await tick();
      expect(cameraPosition().distanceTo(panorama)).toBeLessThan(0.001);
    },
  );

  it.each([false, true])(
    'focuses the initially selected period before any click (strict=%s)',
    async (strict) => {
      await render(periodProps(1), strict);
      const arrival = cameraPosition();
      await clickFocus();
      expect(cameraPosition().distanceTo(arrival)).toBeLessThan(0.001);
    },
  );

  it('waits for the selected period to appear in loaded data', async () => {
    await render({ ...periodProps(1), places: [], routes: [] });
    const overview = cameraPosition();
    await render(periodProps(1));
    expect(cameraPosition().distanceTo(overview)).toBeGreaterThan(1);
    const arrival = cameraPosition();
    await clickFocus();
    expect(cameraPosition().distanceTo(arrival)).toBeLessThan(0.001);
  });

  it('keeps a biography landmark in focus when the default poem focus updates', async () => {
    const traceTarget = { id: 'hangzhou', name: '杭州', lng: 120.15, lat: 30.28 };
    await render({ traceTarget });
    const traced = cameraPosition();
    await render({ traceTarget, poemFocus });
    expect(cameraPosition().distanceTo(traced)).toBeLessThan(0.001);
    await render({ traceTarget, poemFocus: { ...poemFocus, key: 'default-poem:2' } });
    expect(cameraPosition().distanceTo(traced)).toBeLessThan(0.001);
  });

  it('keeps a biography province in focus while background poem data arrives', async () => {
    await render({ traceRegion: '四川省' });
    const traced = cameraPosition();
    await render({ traceRegion: '四川省', poemFocus });
    expect(cameraPosition().distanceTo(traced)).toBeLessThan(0.001);
    await render({ traceRegion: '四川省', poemFocus: { ...poemFocus, key: 'default-poem:2' } });
    expect(cameraPosition().distanceTo(traced)).toBeLessThan(0.001);
  });

  it('restores poem focusing after leaving the biography landmark', async () => {
    const traceTarget = { id: 'hangzhou', name: '杭州', lng: 120.15, lat: 30.28 };
    await render({ traceTarget, poemFocus });
    await render({ poemFocus, traceTarget: null });
    const restored = cameraPosition();
    await render({ poemFocus: { ...poemFocus, key: 'default-poem:2' } });
    expect(cameraPosition().distanceTo(restored)).toBeLessThan(0.001);
  });

  it.each(['landmark', 'province'])(
    'prioritizes the biography %s on the first frame',
    async (kind) => {
      const trace =
        kind === 'landmark'
          ? { traceTarget: { id: 'hangzhou', name: '杭州', lng: 120.15, lat: 30.28 } }
          : { traceRegion: '四川省' };
      await render(trace);
      const expected = cameraPosition();
      await act(async () => root.render(null));
      await render({ ...trace, poemFocus }, true);
      expect(cameraPosition().distanceTo(expected)).toBeLessThan(0.001);
    },
  );

  it('still focuses the next period after arrival', async () => {
    await render(periodProps(1));
    const first = cameraPosition();
    await render(periodProps(3));
    expect(cameraPosition().distanceTo(first)).toBeGreaterThan(0.1);
    const second = cameraPosition();
    await clickFocus();
    expect(cameraPosition().distanceTo(second)).toBeLessThan(0.001);
  });
});
