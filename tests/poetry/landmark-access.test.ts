import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { avoidLandmarkFootprints, insideLandmark, landmarkStandingPoint, occludedByLandmark, type LandmarkObstacle } from '@/lib/poetry/landmark-access';
import { buildTerrainAwareRoute } from '@/lib/poetry/terrain-route';
import { MapLandmarkInstances, resolveMapLandmarkTargets, seatedLandmarkObstacle, type MapLandmarkTarget } from '@/lib/poetry/map-landmark-instances';
import { LANDMARK_ARCHETYPES } from '@/lib/poetry/landmark-archetypes';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { TRAVELER_DIRECTIONS, travelerFrontBiasedDirection } from '@/lib/poetry/traveler-motion';

const terrain = { at: () => 0, metres: () => 0 };
const site = (x = 0, z = 0, yaw = 0): LandmarkObstacle => ({ id: `${x}:${z}`, x, z, yaw, halfWidth: 0.4, halfDepth: 0.32 });
const endpoint = (s: LandmarkObstacle) => ({ wx: s.x, wz: s.z });

describe('building access shared by verse and poet routes', () => {
  it('uses front or three-quarter paintings for every stationary camera direction', () => {
    for (const direction of TRAVELER_DIRECTIONS)
      expect(['s', 'se', 'sw']).toContain(travelerFrontBiasedDirection(direction));
  });
  it.each([0, .18, -.3, Math.PI / 2, Math.PI])('stops outside the entrance and avoids both rotated buildings (yaw %s)', yaw => {
    const sites = [site(0, 0, yaw), site(3, -4, -.22)];
    const route = buildTerrainAwareRoute(endpoint(sites[0]), endpoint(sites[1]), 'walker', terrain, null, (x, z) => [x, z], sites);
    for (const t of [0, 1]) {
      const p = route.curve.getPointAt(t), expected = landmarkStandingPoint(sites[t], .36);
      expect(new THREE.Vector2(p.x, p.z).distanceTo(expected)).toBeLessThan(.001);
    }
    for (const p of route.curve.getSpacedPoints(1000))
      expect(sites.some(s => insideLandmark(new THREE.Vector2(p.x, p.z), s, .02))).toBe(false);
  });
  it('detours around a third building without discarding the existing valley waypoints', () => {
    const sites = [site(0, 0, .3)];
    const points = avoidLandmarkFootprints([new THREE.Vector2(-2, 0), new THREE.Vector2(0, 0), new THREE.Vector2(2, 0)], sites);
    expect(points.length).toBeGreaterThan(2);
    expect(points[0].x).toBe(-2); expect(points.at(-1)!.x).toBe(2);
    for (let i = 1; i < points.length; i++) for (let j = 0; j <= 50; j++)
      expect(insideLandmark(points[i - 1].clone().lerp(points[i], j / 50), sites[0])).toBe(false);
  });
  it('keeps endpoints outside the union of adjacent symbols', () => {
    const sites = [site(), site(.15, .3, .22)];
    const points = avoidLandmarkFootprints([new THREE.Vector2(0, 0), new THREE.Vector2(2, -2)], sites);
    expect(points.at(-1)!.distanceTo(new THREE.Vector2(2, -2))).toBeLessThan(.001);
    for (let i = 1; i < points.length; i++) for (let t = 0; t <= 50; t++)
      expect(sites.some(s => insideLandmark(points[i - 1].clone().lerp(points[i], t / 50), s))).toBe(false);
  });
  it('moors boats on the original river outside the buildings, not at land entrances', () => {
    const sites = [site(0, 0, .4), site(4, 0, -.4)];
    const water = { rivers: [{ name: 'test-river', type: 'LineString' as const, coordinates: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] }], lakes: [] };
    const route = buildTerrainAwareRoute(endpoint(sites[0]), endpoint(sites[1]), 'boat', terrain, water, (x, z) => [x, z], sites);
    expect(route.snappedToRiver).toBe(true);
    for (const p of route.curve.getSpacedPoints(200)) {
      expect(Math.abs(p.z)).toBeLessThan(.001);
      expect(sites.some(s => insideLandmark(new THREE.Vector2(p.x, p.z), s))).toBe(false);
    }
    expect(route.elevation.onWater.every(value => value === 1)).toBe(true);
  });
  it('uses the actual placement yaw/scale for city, temple, ferry and frontier families', () => {
    for (const name of ['洛阳', '襄阳', '岳阳楼', '瓜洲渡', '玉门关', '寒山寺', '长安']) {
      const location = name === '寒山寺' ? [120.5683, 31.3112] : name === '长安' ? [108.9402, 34.3416] : [112, 32];
      const descriptor = mapLandmarkForPlace({ name, ancientName: name, lng: location[0], lat: location[1], category: /阳|长安/.test(name) ? 'city' : undefined });
      expect(descriptor?.access, name).toBeDefined();
      expect(descriptor!.access!.halfWidth).toBeGreaterThan(.1);
    }
    expect(mapLandmarkForPlace({ name: '泰山', lng: 117.1056, lat: 36.2558 })?.access).toBeDefined();
  });
  it('occludes a scholar behind the architecture but leaves a foreground apron visible', () => {
    const model = new THREE.Group(); model.userData.architecturalBounds = new THREE.Box3(new THREE.Vector3(-.4, 0, -.3), new THREE.Vector3(.4, .8, .3));
    expect(occludedByLandmark(new THREE.Vector3(0, 1, 3), new THREE.Vector3(0, 0, -.5), [model])).toBe(true);
    expect(occludedByLandmark(new THREE.Vector3(0, 1, 3), new THREE.Vector3(0, 0, .6), [model])).toBe(false);
    model.visible = false;
    expect(occludedByLandmark(new THREE.Vector3(0, 1, 3), new THREE.Vector3(0, 0, -.5), [model])).toBe(false);
  });
});

describe('independent map model lifetime', () => {
  it('reserves the actual seated bank position before the model finishes loading', () => {
    const target = resolveMapLandmarkTargets([{ name: '江陵', category: 'city', lng: 112, lat: 30 }])[0];
    const terrain = (x: number) => x > .12 ? .7 : 0;
    const obstacle = seatedLandmarkObstacle(target, 0, 0, terrain)!;
    const model = new THREE.Group();
    const spec = LANDMARK_ARCHETYPES['city-gate'];
    model.userData.archetypeId = 'city-gate';
    model.userData.footprint = { width: spec.footprintWidth, depth: spec.footprintDepth };
    target.landmark.seat(model, 0, 0, terrain);
    expect(Math.hypot(model.position.x, model.position.z)).toBeGreaterThan(.05);
    expect(obstacle.x).toBe(model.position.x);
    expect(obstacle.z).toBe(model.position.z);
  });
  const target = (key: string, load = vi.fn(async () => new THREE.Group())): MapLandmarkTarget => ({ key, lng: 112, lat: 32, landmark: { id: key, maxDistance: 30, focusDistance: 8, load, seat: vi.fn() } });
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  it('keeps origin mounted when destination is added and releases only obsolete sites', async () => {
    const scene = new THREE.Scene(), release = vi.fn(), registry = new MapLandmarkInstances(scene, vi.fn(), release);
    const a = target('origin'), b = target('destination');
    registry.reconcile([a]); await flush(); const origin = registry.models.get(a.key);
    registry.reconcile([a, b]); await flush(); registry.reconcile([a, b]);
    expect(registry.models.size).toBe(2); expect(registry.models.get(a.key)).toBe(origin);
    expect(a.landmark.load).toHaveBeenCalledTimes(1); expect(b.landmark.load).toHaveBeenCalledTimes(1);
    registry.reconcile([b]); expect(release).toHaveBeenCalledWith(origin); expect(registry.models.size).toBe(1);
    registry.dispose(); expect(scene.children).toHaveLength(0);
  });
  it('discards late asset loads after navigating away or disposing the scene', async () => {
    let resolve!: (model: THREE.Group) => void;
    const load = vi.fn(() => new Promise<THREE.Group>(r => { resolve = r; }));
    const scene = new THREE.Scene(), release = vi.fn(), registry = new MapLandmarkInstances(scene, vi.fn(), release);
    registry.reconcile([target('old', load)]); registry.reconcile([]); registry.dispose();
    const model = new THREE.Group(); resolve(model); await flush();
    expect(scene.children).toHaveLength(0); expect(release).toHaveBeenCalledWith(model);
  });
  it('resolves both cities and deduplicates identical aliases at one coordinate', () => {
    const a = { name: '襄阳', ancientName: '襄阳', lng: 112.14, lat: 32.04, category: 'city' };
    const b = { name: '洛阳', ancientName: '洛阳', lng: 112.45, lat: 34.62, category: 'city' };
    const targets = resolveMapLandmarkTargets([a, b, { ...a }]);
    expect(targets).toHaveLength(2); expect(targets.map(t => t.landmark.id)).toContain('luoyang');
  });
});
