// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ChinaScrollMap3D,
  type ChinaScrollMap3DProps,
} from '@/components/poetry/china-scroll-map-3d';
import { FEATURED_GEO_POEMS } from '@/lib/poetry/geo-gazetteer';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { buildMapJourney } from '@/lib/poetry/map-exploration';
import { poemRouteKey } from '@/lib/poetry/poem-geography';
import { projectChina } from '@/components/poetry/china-scroll-map';
import * as mapLandmarks from '@/lib/poetry/map-landmarks';

const frames = vi.hoisted(() => ({ camera: null as unknown, scene: null as unknown, controls: null as unknown, pick: vi.fn(), hoverProvince: vi.fn() }));

vi.mock('three/examples/jsm/controls/OrbitControls.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/examples/jsm/controls/OrbitControls.js')>();
  return { OrbitControls: class extends actual.OrbitControls {
    constructor(...args: ConstructorParameters<typeof actual.OrbitControls>) {
      super(...args);
      frames.controls = this;
    }
  } };
});

// Keep the real scene, camera, controls and focus effects. Stub only GPU rendering and assets.
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement('canvas');
      setPixelRatio() {}
      setSize() {}
      clear() {}
      clearDepth() {}
      dispose() {}
      render(_scene: unknown, camera: unknown) {
        frames.camera = camera;
        frames.scene = _scene;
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
      pick: frames.pick,
      hoverProvince: frames.hoverProvince,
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
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value() {} });
    Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { configurable: true, value() {} });
    frames.camera = null;
    frames.pick.mockReset().mockReturnValue('四川省');
    frames.hoverProvince.mockReset();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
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
  const caishi = { id: 'caishi-niuzhu', name: '采石矶', lng: 118.4608, lat: 31.6634 };
  const caishiModel = () => {
    const model = new THREE.Group();
    const building = new THREE.Mesh(new THREE.BoxGeometry(.65, .576, .676));
    building.position.y = .298; model.add(building);
    return model;
  };
  const useCaishiModel = (load: () => Promise<THREE.Group>) => {
    vi.spyOn(mapLandmarks, 'mapLandmarkForPlace').mockImplementation(place => place?.id === caishi.id ? {
      id: caishi.id, maxDistance: 34, focusDistance: 8.2, bearing: -.44, load,
      seat(model, x, z) { model.position.set(x, 0, z); },
    } : undefined);
  };
  it('closes in on a loaded Caishi model and allows its camera distance below six', async () => {
    useCaishiModel(async () => caishiModel());
    await render({ places: [], selectedPlaceId: null, traceTarget: caishi, rightInset: 360 });
    await tick();
    const controls = frames.controls as OrbitControls;
    expect(cameraPosition().distanceTo(controls.target)).toBeLessThan(6);
    expect(controls.minDistance).toBeLessThan(6);
  });
  it('finishes the same focus after a one-second frame gap instead of advancing only one animation step', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    let elapsed = 0;
    vi.spyOn(THREE.Clock.prototype, 'getElapsedTime').mockImplementation(() => elapsed);
    useCaishiModel(async () => caishiModel());
    await render({ places: [], selectedPlaceId: null, traceTarget: caishi });
    elapsed = 1; await tick();
    expect(cameraPosition().distanceTo((frames.controls as OrbitControls).target)).toBeLessThan(6);
  });
  it('refocuses an explicit repeat selection, while input rerenders preserve a manual camera', async () => {
    useCaishiModel(async () => caishiModel());
    const props = { places: [], selectedPlaceId: null, traceTarget: caishi, traceFocusRequest: 1 };
    await render(props); await tick();
    const controls = frames.controls as OrbitControls, camera = frames.camera as THREE.PerspectiveCamera;
    const focused = cameraPosition();
    controls.dispatchEvent({ type: 'start' });
    camera.position.add(new THREE.Vector3(3, 0, 0)); controls.update();
    const manual = cameraPosition();
    await render({ ...props, traceTarget: { ...caishi } });
    expect(cameraPosition().distanceTo(manual)).toBeLessThan(.001);
    await render({ ...props, traceFocusRequest: 2 }); await tick();
    expect(cameraPosition().distanceTo(focused)).toBeLessThan(.001);
  });
  it.each([false, true])('refines a late-loaded model unless the user has moved the camera (manual=%s)', async manual => {
    let finish!: (model: THREE.Group) => void;
    useCaishiModel(() => new Promise(resolve => { finish = resolve; }));
    await render({ places: [], selectedPlaceId: null, traceTarget: caishi });
    const camera = frames.camera as THREE.PerspectiveCamera, controls = frames.controls as OrbitControls;
    if (manual) {
      controls.dispatchEvent({ type: 'start' });
      camera.position.add(new THREE.Vector3(3, 0, 0)); controls.update();
    }
    const before = cameraPosition();
    await act(async () => finish(caishiModel())); await tick();
    if (manual) expect(cameraPosition().distanceTo(before)).toBeLessThan(.001);
    else expect(cameraPosition().distanceTo(controls.target)).toBeLessThan(6);
  });
  it('frames successive walking periods from the side-front, stays steady during travel, and preserves manual views', async () => {
    const poet = findPoetItinerary('李白')!;
    const analysis = itineraryToGeographyAnalysis(poet);
    for (const index of [2, 3]) {
      const props = {
        places: analysis.places, routes: analysis.routes,
        selectedPlaceId: poet.stops[index].id, rightInset: 360,
        journey: { ...buildMapJourney(poet, poet.stops[index].id), singleSegment: true },
      };
      await render(props);
      const controls = frames.controls as OrbitControls, camera = frames.camera as THREE.PerspectiveCamera;
      const route = analysis.routes.find(r => r.toIndex === index)!;
      const a = analysis.places[route.fromIndex], b = analysis.places[route.toIndex];
      const [ax, az] = projectChina(a.lng!, a.lat!), [bx, bz] = projectChina(b.lng!, b.lat!);
      const heading = new THREE.Vector3(bx - ax, 0, bz - az).normalize();
      const view = camera.position.clone().sub(controls.target).setY(0).normalize();
      expect(view.dot(heading)).toBeGreaterThan(.3);
      const before = camera.position.clone(); await tick(); await tick();
      expect(camera.position.distanceTo(before)).toBeLessThan(.001);
      await render({ ...props, rightInset: 240 });
      expect(camera.position.clone().sub(controls.target).setY(0).normalize().dot(view)).toBeGreaterThan(.999);
      // A deliberate camera interaction cancels automatic framing; drawer/UI rerenders cannot restore it.
      controls.dispatchEvent({ type: 'start' });
      const delta = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), .4);
      camera.position.copy(controls.target).add(delta); camera.lookAt(controls.target); controls.update();
      const manual = camera.position.clone().sub(controls.target).normalize();
      await render({ ...props, rightInset: 300 });
      expect(camera.position.clone().sub(controls.target).normalize().dot(manual)).toBeGreaterThan(.999);
    }
  });
  it('keeps the focused landmark mounted across search-input rerenders', async () => {
    const load = vi.fn(async () => new THREE.Group());
    const descriptor = { id: 'test-tower', maxDistance: 200, focusDistance: 10, load, seat: vi.fn() };
    vi.spyOn(mapLandmarks, 'mapLandmarkForPlace').mockImplementation((place) => place?.id === 'test-tower' ? descriptor : undefined);
    const trace = { id: 'test-tower', name: '岳阳楼', lng: 113.0956, lat: 29.3834 };
    await render({ places: [], selectedPlaceId: null, traceTarget: { ...trace } });
    expect(load).toHaveBeenCalledTimes(1);
    // Typing rerenders the parent with new arrays/objects but the same selected place.
    await render({ places: [], selectedPlaceId: null, traceTarget: { ...trace } });
    await render({ places: [], selectedPlaceId: null, traceTarget: { ...trace } });
    expect(load).toHaveBeenCalledTimes(1);
    await render({ places: [], selectedPlaceId: null, traceTarget: { ...trace, lng: 114 } });
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('mounts both verse endpoints, retains both while typing, and stops the scholar outside the city', async () => {
    const load = vi.fn(async () => {
      const group = new THREE.Group(); group.name = 'test-city';
      group.add(new THREE.Mesh(new THREE.BoxGeometry(.6, .6, .6), new THREE.MeshBasicMaterial()));
      return group;
    });
    vi.spyOn(mapLandmarks, 'mapLandmarkForPlace').mockImplementation(place =>
      place?.id === 'city-a' || place?.id === 'city-b' ? {
        id: place.id, maxDistance: 200, focusDistance: 10, load,
        access: { halfWidth: .3, halfDepth: .3, yaw: 0 },
        seat: (model, x, z) => { model.position.set(x, .3, z); model.userData.labelHeight = .7; },
      } : undefined);
    const pair = [
      { ...places[0], id: 'city-a', ancientName: '襄阳', lng: 112.14, lat: 32.04 },
      { ...places[0], id: 'city-b', ancientName: '洛阳', lng: 112.45, lat: 34.62 },
    ];
    const route = { fromIndex: 0, toIndex: 1, label: '襄阳 → 洛阳', distanceNote: '', kind: 'imagined' as const };
    const props = { places: pair, routes: [route], selectedPlaceId: pair[0].id,
      poemFocus: { key: 'verse:both', mode: 'verse' as const, fitPlaceIds: pair.map(p => p.id), highlightedPlaceIds: pair.map(p => p.id), activeRouteKeys: [poemRouteKey(route)] } };
    await render(props); await tick();
    const scene = frames.scene as THREE.Scene;
    const models = scene.children.filter(model => model.name === 'test-city');
    expect(models).toHaveLength(2); expect(models.every(model => model.visible)).toBe(true);
    const scholar = host.querySelector<HTMLElement>('[data-renderer="directional"]')!;
    expect(scholar.dataset.anim).toBe('idle');
    expect(['s', 'se', 'sw']).toContain(scholar.dataset.direction);
    await render({ ...props, places: pair.map(p => ({ ...p })) });
    expect(load).toHaveBeenCalledTimes(2);
    expect(scene.children.filter(model => model.name === 'test-city')).toEqual(models);
    await render({ ...props, poemFocus: { ...props.poemFocus, mode: 'country' }, selectedPlaceId: null });
    expect(scene.children.filter(model => model.name === 'test-city')).toHaveLength(0);
  });
  const clickFocus = async () => {
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="聚焦当前诗词地点"]')!.click();
    });
    await tick();
  };

  it('keeps the first stop standing and front-facing when the camera rotates behind it', async () => {
    await render(periodProps(0));
    const viewport = host.querySelector<HTMLElement>('[data-renderer="directional"]')!;
    expect(viewport).not.toBeNull();
    expect(viewport.dataset.anim).toBe('idle');
    expect(viewport.dataset.frame).toBe('0');
    const controls = frames.controls as OrbitControls;
    controls.enableDamping = false;
    const camera = frames.camera as THREE.PerspectiveCamera;
    const distance = controls.getDistance();
    camera.position.copy(controls.target).add(new THREE.Vector3(distance * .8, distance * .6, 0));
    camera.lookAt(controls.target);
    controls.update();
    await tick();
    expect(viewport.dataset.direction).toBe('s');
    camera.position.copy(controls.target).add(new THREE.Vector3(-distance * .8, distance * .6, 0));
    camera.lookAt(controls.target);
    controls.update();
    await tick();
    expect(viewport.dataset.direction).toBe('s');
    expect(viewport.dataset.frame).toBe('0');
    expect(viewport.querySelector('img')?.getAttribute('src')).toContain('scholar-25d-v2.webp');
  });

  it('animates the atlas on a real route, preserves gait on camera updates and stands at arrival', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    let time = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    await render(periodProps(3));
    const viewport = host.querySelector<HTMLElement>('[data-renderer="directional"]')!;
    const advance = async (count: number) => { for (let i = 0; i < count; i++) { time += 50; await tick(); } };
    await advance(28);
    expect(['walk', 'climb', 'descend']).toContain(viewport.dataset.anim);
    expect(Number(viewport.dataset.frame)).toBeGreaterThan(0);
    const previousFrame = viewport.dataset.frame;
    await advance(3);
    expect(viewport.dataset.frame).not.toBe(previousFrame);
    await advance(700);
    expect(viewport.dataset.anim).toBe('idle');
    expect(viewport.dataset.frame).toBe('0');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="重走当前诗词路线"]')!.click());
    await advance(6);
    expect(Number(viewport.dataset.frame)).toBeGreaterThan(0);
    expect(viewport.dataset.anim).not.toBe('idle');
  });

  it('falls back to the original traveler if the optional directional atlas cannot load', async () => {
    await render(periodProps(0));
    const img = host.querySelector<HTMLImageElement>('[data-renderer="directional"] img')!;
    await act(async () => img.dispatchEvent(new Event('error')));
    await tick();
    expect(host.querySelector('[data-renderer="directional"]')).toBeNull();
    expect(img.getAttribute('src')).toContain('scholar-idle.webp');
  });

  it('rows through directional frames, moors at arrival and replays from the beginning', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    let time=1000;
    vi.spyOn(performance,'now').mockImplementation(()=>time);
    const poem=FEATURED_GEO_POEMS.find(item=>item.poem.title==='早发白帝城')!;
    const waterProps={places:poem.places,routes:poem.routes,selectedPlaceId:poem.places[1].id,
      poemFocus:{...poemFocus,mode:'verse' as const,key:'boat-test',highlightedPlaceIds:poem.places.map(place=>place.id),fitPlaceIds:poem.places.map(place=>place.id),activeRouteKeys:poem.routes.map(poemRouteKey)}};
    await render(waterProps);
    const viewport=host.querySelector<HTMLElement>('[data-renderer="boat-directional"]')!;
    expect(viewport).not.toBeNull();
    expect(viewport.querySelector('img')?.getAttribute('src')).toContain('scholar-boat-25d-v6.webp');
    const advance=async(count:number)=>{for(let i=0;i<count;i++){time+=50;await tick();}};
    await advance(30);
    expect(['boat','boat-fast','boat-slow']).toContain(viewport.dataset.anim);
    expect(Number(viewport.dataset.frame)).toBeGreaterThan(0);
    const frame=viewport.dataset.frame;
    await advance(5);
    expect(viewport.dataset.frame).not.toBe(frame);
    await advance(700);
    expect(viewport.dataset.anim).toBe('boat-idle');
    expect(viewport.dataset.frame).toBe('0');
    const controls = frames.controls as OrbitControls;
    const camera = frames.camera as THREE.PerspectiveCamera;
    controls.enableDamping = false;
    const distance = controls.getDistance();
    const [endX, endY] = projectChina(poem.places[1].lng!, poem.places[1].lat!);
    controls.dispatchEvent({ type: 'start' });
    controls.target.set((endX - 500) * .085, 0, (endY - 380) * .085);
    let switches = 0;
    for (let i = 0; i < 8; i++) {
      const previous = viewport.dataset.direction;
      const angle = i * Math.PI / 4;
      camera.position.copy(controls.target).add(new THREE.Vector3(Math.sin(angle) * distance * .8, distance * .6, Math.cos(angle) * distance * .8));
      camera.lookAt(controls.target);
      controls.update();
      await advance(1);
      if (previous !== viewport.dataset.direction) {
        switches++;
        const outgoing = host.querySelector<HTMLElement>('[data-renderer="boat-directional-previous"]')!.parentElement!;
        expect(outgoing.style.display).toBe('block');
        expect(viewport.parentElement!.style.opacity).toBe('0');
        await advance(4);
        expect(outgoing.style.display).toBe('none');
        expect(viewport.parentElement!.style.opacity).toBe('1');
      }
      expect(viewport.dataset.anim).toBe('boat-idle');
      expect(viewport.dataset.frame).toBe('0');
    }
    expect(switches).toBeGreaterThan(2);
    await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="重走当前诗词路线"]')!.click());
    await advance(8);
    expect(Number(viewport.dataset.frame)).toBeGreaterThan(0);
    const img=viewport.querySelector('img')!;
    await act(async()=>img.dispatchEvent(new Event('error')));
    await tick();
    expect(viewport.dataset.renderer).toBe('legacy');
    expect(img.getAttribute('src')).toContain('scholar-boat-strip.webp');
  });

  it('keeps a moored boat facing the same way when panning the view from a fixed camera', async () => {
    const poem = FEATURED_GEO_POEMS.find(item => item.poem.title === '早发白帝城')!;
    await render({ places: poem.places, routes: poem.routes, selectedPlaceId: poem.places[1].id,
      poemFocus: { ...poemFocus, mode: 'verse', key: 'boat-pan', highlightedPlaceIds: poem.places.map(place => place.id), fitPlaceIds: poem.places.map(place => place.id), activeRouteKeys: poem.routes.map(poemRouteKey) } });
    const viewport = host.querySelector<HTMLElement>('[data-renderer="boat-directional"]')!;
    const controls = frames.controls as OrbitControls;
    const camera = frames.camera as THREE.PerspectiveCamera;
    controls.enableDamping = false;
    const position = camera.position.clone();
    const target = controls.target.clone();
    await tick();
    const facing = viewport.dataset.direction;
    // Looking left/right from the same position cannot reveal another side of the boat.
    const ray = target.clone().sub(position);
    controls.target.copy(position).add(ray.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3));
    controls.update();
    await tick();
    expect(camera.position.distanceTo(position)).toBeLessThan(.001);
    expect(viewport.dataset.frame).toBe('0');
    expect(viewport.dataset.direction).toBe(facing);
  });

  it('keeps the boat moored for reduced motion with camera-relative direction', async () => {
    const poem=FEATURED_GEO_POEMS.find(item=>item.poem.title==='早发白帝城')!;
    await render({places:poem.places,routes:poem.routes,selectedPlaceId:poem.places[1].id,
      poemFocus:{...poemFocus,mode:'verse' as const,key:'boat-reduced',highlightedPlaceIds:poem.places.map(place=>place.id),fitPlaceIds:poem.places.map(place=>place.id),activeRouteKeys:poem.routes.map(poemRouteKey)}});
    const viewport=host.querySelector<HTMLElement>('[data-renderer="boat-directional"]')!;
    expect(viewport.dataset.anim).toBe('boat-idle');
    expect(viewport.dataset.frame).toBe('0');

    const controls=frames.controls as OrbitControls;
    const camera=frames.camera as THREE.PerspectiveCamera;
    controls.enableDamping=false;
    const distance=controls.getDistance();
    const directions=new Set<string>();
    // Sweep a full orbit, including the actual boat's off-centre perspective.
    // Eight sparse samples around the map target can miss a boat view entirely.
    for(let i=0;i<96;i++){
      const angle=i*Math.PI/48;
      camera.position.copy(controls.target).add(new THREE.Vector3(Math.sin(angle)*distance*.8,distance*.6,Math.cos(angle)*distance*.8));
      camera.lookAt(controls.target);
      controls.update();
      await tick();
      directions.add(viewport.dataset.direction!);
      expect(viewport.dataset.frame).toBe('0');
      expect(viewport.querySelector('img')?.getAttribute('src')).toContain('scholar-boat-25d-v6.webp');
    }
    expect(directions.has('w')).toBe(true);
    expect(directions.has('nw')).toBe(true);
    expect(directions.has('sw')).toBe(true);
  });

  it('restores left rotation, Shift-left pan and wheel zoom without the view adjustment panel', async () => {
    await render({ poemFocus: { ...poemFocus, mode: 'country' }, selectedPlaceId: null });
    const controls = frames.controls as OrbitControls;
    controls.enableDamping = false;
    const camera = frames.camera as THREE.PerspectiveCamera;
    const canvas = host.querySelector('canvas')!;
    const drag = async (shiftKey = false) => {
      await act(async () => {
        for (const [type, x, y, buttons] of [
          ['pointerdown', 400, 300, 1], ['pointermove', 470, 340, 1], ['pointerup', 470, 340, 0],
        ] as const) {
          const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons, shiftKey });
          Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
          canvas.dispatchEvent(event);
        }
      });
      await tick();
    };
    const rotateButton = host.querySelector<HTMLButtonElement>('[aria-label="旋转地图"]')!;
    expect(rotateButton.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[aria-label="调整地图视角"]')).toBeNull();
    expect(host.querySelector('[aria-label="地图视角调节"]')).toBeNull();
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.ROTATE);
    const target = controls.target.clone();
    const direction = camera.position.clone().sub(target).normalize();
    const distance = controls.getDistance();
    await drag();
    expect(controls.target.distanceTo(target)).toBeLessThan(.001);
    const rotated = camera.position.clone().sub(controls.target).normalize();
    expect(rotated.distanceTo(direction)).toBeGreaterThan(.01);
    expect(controls.getDistance()).toBeCloseTo(distance);
    await drag(true);
    expect(controls.target.distanceTo(target)).toBeGreaterThan(.1);
    expect(camera.position.clone().sub(controls.target).normalize().distanceTo(rotated)).toBeLessThan(.001);
    const panned = controls.target.clone();
    await drag();
    expect(controls.target.distanceTo(panned)).toBeLessThan(.001);
    await act(async () => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true })));
    expect(controls.getDistance()).toBeLessThan(distance);
    await act(async () => rotateButton.click());
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.PAN);
    expect(host.querySelector('[aria-label="地图视角调节"]')).toBeNull();
  });

  it('uses the shared city model for Changan and Hangzhou across legacy trace entries', async () => {
    const resolve = mapLandmarks.mapLandmarkForPlace;
    vi.spyOn(mapLandmarks, 'mapLandmarkForPlace').mockImplementation(place => {
      const descriptor = resolve(place);
      if (!descriptor) return undefined;
      return { ...descriptor, load: async () => {
        const model = new THREE.Group(); model.name = descriptor.id;
        model.userData.archetypeId = 'city-gate';
        model.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.9, 1.8)));
        return model;
      } };
    });
    await render({ traceTarget: { id: 'changan-xian', name: '长安', lng: 108.9402, lat: 34.3416 } });
    await tick();
    const scene = frames.scene as THREE.Scene;
    const model = scene.getObjectByName('changan-xian');
    expect(model).toBeDefined();
    expect(model!.userData.archetypeId).toBe('city-gate');
    expect(new THREE.Box3().setFromObject(model!).getSize(new THREE.Vector3()).y).toBeLessThan(1);
    expect(scene.getObjectByProperty('type', 'Mesh')).toBeDefined();
    await render({ traceTarget: { id: 'hangzhou', name: '杭州', lng: 120.15, lat: 30.28 } });
    await tick();
    expect(scene.getObjectByName('changan-xian')).toBeUndefined();
    expect(scene.getObjectByName('hangzhou')?.userData.archetypeId).toBe('city-gate');
  });

  it('shows delayed province feedback without moving the camera or selecting a province, and clears on exit and drag', async () => {
    const onSelectProvince = vi.fn();
    await render({ onSelectProvince, poemFocus: { ...poemFocus, mode: 'country' }, selectedPlaceId: null });
    const initial = cameraPosition();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const canvas = host.querySelector('canvas')!;
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: -100, clientY: -100, buttons: 0 }));
    await act(async () => vi.advanceTimersByTime(149));
    expect(frames.hoverProvince).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(frames.hoverProvince).toHaveBeenLastCalledWith('四川省', true);
    expect(host.querySelector('[data-province="四川省"] strong')?.textContent).toBe('四川省');
    await tick();
    expect(cameraPosition().distanceTo(initial)).toBeLessThan(0.001);
    expect(onSelectProvince).not.toHaveBeenCalled();
    canvas.dispatchEvent(new MouseEvent('pointerleave'));
    expect(frames.hoverProvince).toHaveBeenLastCalledWith(null, true);
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: -100, clientY: -100, buttons: 0 }));
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: -80, clientY: -80, buttons: 1 }));
    const calls = frames.hoverProvince.mock.calls.length;
    await act(async () => vi.advanceTimersByTime(200));
    expect(frames.hoverProvince).toHaveBeenCalledTimes(calls);

    // Single click on bare province terrain must not enter province view; double-click enters it.
    await act(async () => {
      canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, button: 0 }));
      canvas.dispatchEvent(new MouseEvent('pointerup', { clientX: 200, clientY: 200, button: 0 }));
    });
    expect(onSelectProvince).not.toHaveBeenCalled();
    await act(async () => {
      canvas.dispatchEvent(new MouseEvent('dblclick', { clientX: 200, clientY: 200, button: 0 }));
    });
    expect(onSelectProvince).toHaveBeenCalledWith('四川省');
  });

  it('gives a landmark hover priority over the province underneath', async () => {
    await render({ onSelectProvince() {}, poemFocus: { ...poemFocus, mode: 'country' }, selectedPlaceId: null });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const canvas = host.querySelector('canvas')!;
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: -100, clientY: -100, buttons: 0 }));
    await act(async () => vi.advanceTimersByTime(150));
    const marker = new THREE.Mesh();
    marker.userData.visualGroup = new THREE.Group();
    marker.userData.starEntry = { name: '测试景点', modernName: '测试地点' };
    vi.spyOn(THREE.Raycaster.prototype, 'intersectObjects').mockReturnValue([{ object: marker } as THREE.Intersection]);
    await act(async () => canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 100, clientY: 100, buttons: 0 })));
    expect(frames.hoverProvince).toHaveBeenLastCalledWith(null, true);
    expect(host.textContent).toContain('测试景点（今测试地点）');
  });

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
