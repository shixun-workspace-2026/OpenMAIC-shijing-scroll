import * as THREE from 'three';
import { expect, it } from 'vitest';
import { completeRouteInk } from '@/lib/poetry/route-ink';
import { buildTerrainAwareRoute } from '@/lib/poetry/terrain-route';
import { buildSkiffNavigation } from '@/lib/poetry/skiff-navigation';
import { skiffOverlapsLandmark } from '@/lib/poetry/landmark-access';

it('joins both geographic pins while leaving the safe boat movement and timing unchanged', () => {
  const from = { wx: 0, wz: 0 }, to = { wx: 8, wz: 0 };
  const sites = [0, 8].map(x => ({ x, z: 0, id: String(x), halfWidth: .6, halfDepth: .6, yaw: -.18 }));
  const terrain = { at: () => 0, metres: () => 0 };
  const water = { rivers: [{ name: 'Yangtze', type: 'LineString' as const, coordinates: [[0, 0], [8, 0]] }], lakes: [] };
  const route = buildTerrainAwareRoute(from, to, 'boat', terrain, water, (x, z) => [x, z], sites);
  const nav = buildSkiffNavigation(route.curve, terrain, .88);
  const before = nav.points.map(p => p.toArray());
  const length = route.curve.getLength();
  const ink = completeRouteInk(nav.points, from, to, terrain.at);
  expect(ink.full[0].x).toBe(0); expect(ink.full.at(-1)!.x).toBe(8);
  expect(nav.points[0].x).toBeGreaterThan(1);
  expect(nav.points.at(-1)!.x).toBeLessThan(7);
  expect(ink.departure.at(-1)!.distanceTo(nav.points[0])).toBeLessThan(1e-6);
  expect(ink.arrival[0].distanceTo(nav.points.at(-1)!)).toBeLessThan(1e-6);
  expect(nav.points.map(p => p.toArray())).toEqual(before);
  expect(route.curve.getLength()).toBe(length);
  for (let i = 0; i < nav.points.length; i++) for (const site of sites)
    expect(skiffOverlapsLandmark(new THREE.Vector2(nav.points[i].x, nav.points[i].z), nav.headings[i], site)).toBe(false);
});

it('connects terrain-following endpoints without seams or modifying the movement points', () => {
  const ground = (x: number, z: number) => x * .2 + z * .1;
  const points = [new THREE.Vector3(1, .7, 0), new THREE.Vector3(2, .8, 0)];
  const ink = completeRouteInk(points, { wx: 0, wz: 0 }, { wx: 3, wz: 0 }, ground);
  expect(ink.full[0].y).toBeCloseTo(.045);
  expect(ink.full.at(-1)!.y).toBeCloseTo(.645);
  expect(ink.departure.at(-1)!.y).toBeCloseTo(.7);
  expect(ink.arrival[0].y).toBeCloseTo(.8);
  expect(ink.full).toContain(points[0]); expect(ink.full).toContain(points[1]);
  const connected = completeRouteInk(points, { wx: 1, wz: 0 }, { wx: 2, wz: 0 }, ground);
  expect(connected.departure).toEqual([]); expect(connected.arrival).toEqual([]);
  expect(connected.full).toEqual(points);
});
