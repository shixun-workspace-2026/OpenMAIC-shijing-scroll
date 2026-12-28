import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LANDMARK_ARCHETYPES, resolveArchetypeLandmarkForPlace, seatGlbLandmarkOnTerrain } from '@/lib/poetry/landmark-archetypes';
import { mapLandmarkFocusView, mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { landmarkStandingPoint, insideLandmark } from '@/lib/poetry/landmark-access';
import { buildTerrainAwareRoute } from '@/lib/poetry/terrain-route';
import { POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';

describe('uploaded stone bridge archetype', () => {
  it('ships a lightweight, normalized bridge with an open arch and no solid building skirt', () => {
    const path = `public${LANDMARK_ARCHETYPES['stone-bridge'].glbUrl}`;
    expect(statSync(path).size).toBeLessThan(2_500_000);
    const bytes = readFileSync(path);
    expect(bytes.readUInt32LE(0)).toBe(0x46546c67);
    const data = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    expect(data.nodes.some((n: { name?: string }) => n.name === 'SlopeStoneSkirt')).toBe(false);
    const meshes = data.meshes.flatMap((m: { primitives: { attributes: { POSITION: number } }[] }) =>
      m.primitives.map(p => data.accessors[p.attributes.POSITION]));
    const width = Math.max(...meshes.map((a: { max: number[] }) => a.max[0])) - Math.min(...meshes.map((a: { min: number[] }) => a.min[0]));
    expect(width).toBeCloseTo(1.85, 1);
    expect(data.extensionsRequired ?? []).not.toContain('KHR_draco_mesh_compression');
  });
  it.each(['枫桥', '二十四桥', '朱雀桥', '灞桥', '万里桥', '咸阳桥', '天津桥', '赵州桥', '卢沟桥遗址'])(
    'reuses the bridge for a physical bridge site: %s', name => {
      expect(resolveArchetypeLandmarkForPlace({ name, category: 'landmark', lng: 120, lat: 31 })?.archetype).toBe('stone-bridge');
    },
  );
  it('integrates every bridge already collected in the local gazetteer, including nearby reference points', () => {
    const bridges = POETRY_GEO_LANDMARKS.filter(p => /桥$/.test(p.name));
    expect(bridges.length).toBeGreaterThanOrEqual(6);
    for (const place of bridges) expect(resolveArchetypeLandmarkForPlace(place)?.archetype, place.name).toBe('stone-bridge');
  });
  it('does not turn poem titles, bridge districts, cities or existing dedicated landmarks into bridges', () => {
    for (const name of ['枫桥夜泊', '南京市', '灞桥区', '桥头镇'])
      expect(resolveArchetypeLandmarkForPlace({ name, lng: 120, lat: 31 })?.archetype).not.toBe('stone-bridge');
    expect(resolveArchetypeLandmarkForPlace({ name: '高桥', category: 'city', lng: 120, lat: 31 })?.archetype).toBe('city-gate');
    expect(mapLandmarkForPlace({ id: 'hanshan-temple', name: '寒山寺', lng: 120.5683, lat: 31.3112 })?.id).toBe('hanshan-temple');
    expect(mapLandmarkForPlace({ name: '黄鹤楼', lng: 114.302, lat: 30.544 })?.id).toBe('yellow-crane-tower');
    expect(mapLandmarkForPlace({ name: '枫桥', lng: null, lat: null })).toBeUndefined();
  });
  it('focuses low enough to show the arch and keeps the scholar at the bridge approach', () => {
    const place = { id: 'fengqiao', name: '枫桥', lng: 120.5665, lat: 31.3145 };
    const descriptor = mapLandmarkForPlace(place)!;
    const { camPos, target } = mapLandmarkFocusView(place, new THREE.Vector3(), new THREE.Vector3(), () => 0);
    const offset = camPos.sub(target);
    expect(THREE.MathUtils.radToDeg(Math.asin(offset.y / offset.length()))).toBeCloseTo(24);
    const obstacle = { ...descriptor.access!, id: descriptor.id, x: 0, z: 0 };
    const stop = landmarkStandingPoint(obstacle, .36);
    expect(insideLandmark(stop, obstacle)).toBe(false);
    expect(stop.x).toBeLessThan(-obstacle.halfWidth);
    const route = buildTerrainAwareRoute({ wx: -3, wz: -2 }, { wx: 0, wz: 0 }, 'walker', { at: () => 0, metres: () => 0 }, null, (x, z) => [x, z], [obstacle]);
    expect(route.curve.getPointAt(1).x).toBeCloseTo(stop.x);
    expect(route.curve.getPointAt(1).z).toBeCloseTo(stop.y);
  });
  it('seats on abutments instead of lifting the bridge over relief below the central arch', () => {
    const bridge = new THREE.Group(); bridge.userData.archetypeId = 'stone-bridge';
    bridge.userData.footprint = { width: 1.85, depth: 1.28 };
    bridge.add(new THREE.Mesh(new THREE.BoxGeometry(1.85, .6, 1.28)));
    seatGlbLandmarkOnTerrain(bridge, 0, 0, (x: number) => Math.abs(x) < .25 ? 2 : 0, { scale: .52 });
    expect(bridge.position.y).toBeCloseTo(.005);
    expect(bridge.userData.labelHeight).toBeGreaterThan(.1);
  });
});
