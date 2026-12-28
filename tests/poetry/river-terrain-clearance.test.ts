import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { projectChina } from '@/components/poetry/china-scroll-map';
import { decodeTerrain } from '@/lib/poetry/terrain-height';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { buildTerrainAwareRoute, RiverRouteCurve } from '@/lib/poetry/terrain-route';
import { createWaterGeometryLayer, type WaterGeometryData } from '@/lib/poetry/water-geometry';
import { buildSkiffNavigation, sampleSkiffNavigation } from '@/lib/poetry/skiff-navigation';
import { skiffRenderScale } from '@/lib/poetry/skiff-placement';
import { createRiverNavigationTerrain } from '@/lib/poetry/river-navigation-terrain';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { resolveMapLandmarkTargets, planRiverLandmark } from '@/lib/poetry/map-landmark-instances';
import { skiffOverlapsLandmark } from '@/lib/poetry/landmark-access';

it.each(['李白', '杜甫'])('keeps %s on the original river while the full hull clears bank models', poet => {
  const world = (lng: number, lat: number) => {
    const [x, z] = projectChina(lng, lat); return [(x - 500) * .085, (z - 380) * .085] as const;
  };
  const analysis = itineraryToGeographyAnalysis(findPoetItinerary(poet)!);
  const from = analysis.places.find(p => p.ancientName.includes(poet === '李白' ? '峨眉山' : '白帝城'))!;
  const to = analysis.places.find(p => p.ancientName.includes(poet === '李白' ? '黄鹤楼' : '岳阳楼'))!;
  const base = decodeTerrain(Uint8Array.from(readFileSync('public/poetry/geo/terrain/heights.bin')).buffer);
  const [ax, az] = world(from.lng!, from.lat!), [bx, bz] = world(to.lng!, to.lat!);
  const water = JSON.parse(readFileSync('public/poetry/geo/china-water.json', 'utf8')) as WaterGeometryData;
  const original = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, 'boat', base, water, world);
  const originalPoints = (original.curve as RiverRouteCurve).points;
  const segments = originalPoints.slice(1).map((p, i) => new THREE.Line3(originalPoints[i].clone().setY(0), p.clone().setY(0)));
  const riverPoints = original.curve.getSpacedPoints(2000).map(p => new THREE.Vector2(p.x, p.z));
  const sites = resolveMapLandmarkTargets([from, to]).map(t => planRiverLandmark(t, ...world(t.lng, t.lat), base.at, riverPoints).obstacle!);
  expect(sites).toHaveLength(2);
  const route = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, 'boat', base, water, world, sites);
  const navigation = buildSkiffNavigation(route.curve, base, .88);
  const display = createRiverNavigationTerrain(base); display.setChannels([navigation], sites);
  for (let i = 0; i <= 1200; i++) {
    const t = i / 1200, p = route.curve.getPointAt(t), nav = sampleSkiffNavigation(navigation, t);
    const horizontal = p.clone().setY(0), closest = new THREE.Vector3();
    expect(Math.min(...segments.map(s => s.closestPointToPoint(horizontal, true, closest).distanceTo(horizontal)))).toBeLessThan(1e-5);
    expect(nav.maxScale).toBe(.88);
    for (const site of sites) for (const turn of [-.26, 0, .26])
      expect(skiffOverlapsLandmark(new THREE.Vector2(p.x, p.z), nav.heading + turn, site), `${i}: ${site.id}`).toBe(false);
    for (const x of [-.22, .22]) for (const z of [-.61, .61]) {
      const nx = p.x + (x * Math.cos(nav.heading) + z * Math.sin(nav.heading)) * .88;
      const nz = p.z + (-x * Math.sin(nav.heading) + z * Math.cos(nav.heading)) * .88;
      expect(display.at(nx, nz), `terrain at ${i}`).toBeLessThan(nav.height);
    }
  }
});

it('moves a middle landmark onto the bank while keeping the boat strictly on the mapped river', () => {
  const water = { lakes: [], rivers: [{ name: 'Yangtze', type: 'LineString' as const, coordinates: [[0, 0], [8, 0]] }] };
  const target = resolveMapLandmarkTargets([{ name: '岳阳楼', lng: 113, lat: 29 }])[0];
  const riverPoints = Array.from({ length: 201 }, (_, i) => new THREE.Vector2(i * .04, 0));
  const plan = planRiverLandmark(target, 4, 0, () => 0, riverPoints);
  const site = plan.obstacle!;
  expect(Math.abs(site.z)).toBeGreaterThan(.5);
    const route = buildTerrainAwareRoute({ wx: 0, wz: 0 }, { wx: 8, wz: 0 }, 'boat',
      { at: () => 0, metres: () => 0 }, water, (x, z) => [x, z], [site]);
    const nav = buildSkiffNavigation(route.curve, { at: () => 0 }, .88);
    for (let i = 0; i <= 600; i++) {
      const p = route.curve.getPointAt(i / 600);
      expect(p.z).toBeCloseTo(0, 6);
      expect(skiffOverlapsLandmark(new THREE.Vector2(p.x, p.z), sampleSkiffNavigation(nav, i / 600).heading, site)).toBe(false);
    }
    expect(route.curve.getPointAt(0).x).toBe(0);
    expect(route.curve.getPointAt(1).x).toBe(8);
    expect(route.elevation.onWater.every(x => x === 1)).toBe(true);
});

it('keeps the whole turning hull clear throughout the real Jianghan mountain corridor', () => {
  const world = (lng: number, lat: number) => {
    const [x, z] = projectChina(lng, lat); return [(x - 500) * .085, (z - 380) * .085] as const;
  };
  const analysis = itineraryToGeographyAnalysis(findPoetItinerary('李白')!);
  const from = analysis.places[0], to = analysis.places[1];
  const [ax, az] = world(from.lng!, from.lat!), [bx, bz] = world(to.lng!, to.lat!);
  const water = JSON.parse(readFileSync('public/poetry/geo/china-water.json', 'utf8')) as WaterGeometryData;
  const terrain = decodeTerrain(Uint8Array.from(readFileSync('public/poetry/geo/terrain/heights.bin')).buffer);
  const built = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, 'boat', terrain, water, world);
  const navigation = buildSkiffNavigation(built.curve, terrain);
  const displayTerrain = createRiverNavigationTerrain(terrain);
  displayTerrain.setChannels([navigation]);
  let previousHeight: number | null = null;
  let penetration = 0, maxHeightStep = 0;
  for (let i = 0; i <= 1000; i++) {
    const p = built.curve.getPointAt(i / 1000), nav = sampleSkiffNavigation(navigation, i / 1000);
    const yaw = nav.heading;
    if (previousHeight !== null) maxHeightStep = Math.max(maxHeightStep, Math.abs(nav.height - previousHeight));
    previousHeight = nav.height;
    for (const distance of [5, 25, 100]) for (const offset of [-.03, 0, .03]) {
      const scale = skiffRenderScale(distance, nav.maxScale), angle = yaw + offset;
      for (const x of [-.22, 0, .22]) for (const z of [-.61, -.3, 0, .3, .61]) {
        const nx = p.x + (x * Math.cos(angle) + z * Math.sin(angle)) * scale;
        const nz = p.z + (-x * Math.sin(angle) + z * Math.cos(angle)) * scale;
        penetration = Math.max(penetration, displayTerrain.at(nx, nz) - nav.height);
      }
    }
  }
  expect(built.snappedToRiver).toBe(true);
  expect(penetration).toBe(0);
  expect(maxHeightStep).toBeLessThan(.02);
  expect(Math.min(...navigation.scales)).toBeCloseTo(1.48);
  expect(Math.max(...navigation.scales)).toBeCloseTo(1.48);
  // The original terrain arrays and elevations survive selecting and clearing a route.
  const original = terrain.patches.map(p => p.heights);
  displayTerrain.setChannels([]);
  expect(displayTerrain.patches.map(p => p.heights)).toEqual(original);
});

it('uses horizontal river distance so vertical DEM spikes cannot stall forward motion', () => {
  const curve = new RiverRouteCurve([new THREE.Vector3(0, 0, 0), new THREE.Vector3(5, 30, 0), new THREE.Vector3(10, 0, 0)]);
  expect(curve.getLength()).toBe(10);
  for (let i = 0; i <= 10; i++) expect(curve.getPointAt(i / 10).x).toBeCloseTo(i);
});

it('keeps a curved river route on the exact water geometry instead of cutting across its banks', () => {
  const water: WaterGeometryData = { lakes: [], rivers: [{ name: 'Yangtze', type: 'LineString',
    coordinates: [[0, 0], [2, 0], [2.1, 2], [5, 2], [5.2, 0], [8, 0]] }] };
  const project = (x: number, z: number) => [x, z] as const;
  const terrain = { at: () => 0, metres: () => 0 };
  const layer = createWaterGeometryLayer(water, terrain, project);
  const mesh = layer.group.children[0] as THREE.Mesh;
  const pos = mesh.geometry.getAttribute('position');
  const centers: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i += 2) centers.push(new THREE.Vector3(
    (pos.getX(i) + pos.getX(i + 1)) / 2, 0, (pos.getZ(i) + pos.getZ(i + 1)) / 2));
  const segments = centers.slice(1).map((p, i) => new THREE.Line3(centers[i], p));
  const route = buildTerrainAwareRoute({ wx: 0, wz: 0 }, { wx: 8, wz: 0 }, 'boat', terrain, water, project);
  const out = new THREE.Vector3();
  for (let i = 0; i <= 400; i++) {
    const p = route.curve.getPointAt(i / 400).setY(0);
    expect(Math.min(...segments.map(s => s.closestPointToPoint(p, true, out).distanceTo(p)))).toBeLessThan(1e-5);
  }
  layer.dispose();
});

it('keeps the normal boat scale even when its source terrain contains a narrow gorge', () => {
  const curve = new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(8, 0, 0));
  const open = buildSkiffNavigation(curve, { at: () => 0 });
  expect(sampleSkiffNavigation(open, .5).maxScale).toBeCloseTo(1.48);
  const gorge = buildSkiffNavigation(curve, { at: (x, z) => x > 3 && x < 5 && Math.abs(z) > .24 ? 2 : 0 });
  expect(sampleSkiffNavigation(gorge, .5).maxScale).toBeCloseTo(1.48);
  expect(sampleSkiffNavigation(gorge, .5).height).toBeLessThan(.15);
  expect(sampleSkiffNavigation(gorge, .1).maxScale).toBe(sampleSkiffNavigation(gorge, .5).maxScale);
});

it('retains full-size clearance at the existing protected Xunyang berth', () => {
  const world = (lng: number, lat: number) => {
    const [x, z] = projectChina(lng, lat); return [(x - 500) * .085, (z - 380) * .085] as const;
  };
  const analysis = itineraryToGeographyAnalysis(findPoetItinerary('李白')!);
  const toIndex = analysis.places.findIndex(p => p.ancientName.includes('浔阳'));
  const leg = analysis.routes.find(r => r.toIndex === toIndex)!;
  const from = analysis.places[leg.fromIndex], to = analysis.places[toIndex];
  const [ax, az] = world(from.lng!, from.lat!), [bx, bz] = world(to.lng!, to.lat!);
  const site = { ...mapLandmarkForPlace(to)!.access!, id: to.id, x: bx, z: bz };
  const water = JSON.parse(readFileSync('public/poetry/geo/china-water.json', 'utf8')) as WaterGeometryData;
  const base = decodeTerrain(Uint8Array.from(readFileSync('public/poetry/geo/terrain/heights.bin')).buffer);
  const route = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, 'boat', base, water, world, [site]);
  const navigation = buildSkiffNavigation(route.curve, base, .88), display = createRiverNavigationTerrain(base);
  display.setChannels([navigation], [site]);
  for (const t of [.85, .9, .95, 1]) {
    const p = route.curve.getPointAt(t), nav = sampleSkiffNavigation(navigation, t);
    expect(nav.maxScale).toBe(.88);
    for (const x of [-.22, 0, .22]) for (const z of [-.61, 0, .61]) {
      const nx = p.x + (x * Math.cos(nav.heading) + z * Math.sin(nav.heading)) * .88;
      const nz = p.z + (-x * Math.sin(nav.heading) + z * Math.cos(nav.heading)) * .88;
      expect(display.at(nx, nz)).toBeLessThan(nav.height);
    }
  }
});
