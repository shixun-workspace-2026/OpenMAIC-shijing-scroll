import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createRiverNavigationTerrain } from '@/lib/poetry/river-navigation-terrain';
import { buildSkiffNavigation } from '@/lib/poetry/skiff-navigation';
import { createWaterGeometryLayer } from '@/lib/poetry/water-geometry';
import { TERRAIN_COLS, TERRAIN_ROWS, type Terrain } from '@/lib/poetry/terrain-height';

const sourceTerrain = (): Terrain => ({
  patches: Array.from({ length: TERRAIN_COLS * TERRAIN_ROWS }, (_, i) => ({
    col: i % TERRAIN_COLS, row: Math.floor(i / TERRAIN_COLS), segments: 64,
    heights: new Float32Array(65 * 65).fill(1), metres: new Float32Array(65 * 65).fill(1000),
  })), at: () => 1, metres: () => 1000,
});
const profileFor = (base: Terrain) => buildSkiffNavigation(
  new THREE.LineCurve3(new THREE.Vector3(0, .5, 0), new THREE.Vector3(8, .5, 0)), base);

it('clears a level display bed below the lotus pond and restores it when leaving the site', () => {
  const base = sourceTerrain(), display = createRiverNavigationTerrain(base);
  const site = { id: 'lake', x: 4, z: 0, halfWidth: .61, halfDepth: .58, yaw: -.12 };
  display.setChannels([], [], [site]);
  expect(display.at(4, 0)).toBeCloseTo(.96);
  expect(display.at(4.5, 0)).toBeLessThan(.97);
  expect(display.at(20, 20)).toBe(1);
  expect(display.metres(4, 0)).toBe(1000);
  expect(base.patches.every(p => p.heights.every(h => h === 1))).toBe(true);
  display.setChannels([]);
  expect(display.at(4, 0)).toBe(1);
});

it('changes only the current display valley and restores the original DEM without mutating it', () => {
  const base = sourceTerrain(), display = createRiverNavigationTerrain(base), profile = profileFor(base);
  const originalHeights = base.patches.map(p => p.heights.slice());
  display.setChannels([profile]);
  expect(display.at(4, 0)).toBeLessThan(.5);
  expect(display.at(20, 20)).toBe(1);
  expect(display.metres(4, 0)).toBe(1000);
  expect(base.patches.map(p => p.heights)).toEqual(originalHeights);
  display.setChannels([]);
  expect(display.at(4, 0)).toBe(1);
  expect(display.waterWidthAt(4, 0, .135)).toBe(.135);
  expect(display.patches.every((p, i) => p === base.patches[i])).toBe(true);
});

it('protects an existing landmark foundation while carving the nearby channel', () => {
  const base = sourceTerrain(), display = createRiverNavigationTerrain(base);
  display.setChannels([profileFor(base)], [{ id: 'temple', x: 4, z: .8, halfWidth: .3, halfDepth: .3, yaw: .2 }]);
  expect(display.at(4, .8)).toBe(1);
  expect(display.at(4, 0)).toBeLessThan(.5);
});

it('places the visible river on the same waterline as the fixed-size boat without widening nearby tributaries', () => {
  const base = sourceTerrain(), display = createRiverNavigationTerrain(base), profile = profileFor(base);
  display.setChannels([profile]);
  expect(display.waterWidthAt(4, 0, .135)).toBeGreaterThan(.7);
  expect(display.waterWidthAt(4, .5, .088)).toBe(.088);
  const layer = createWaterGeometryLayer({ lakes: [], rivers: [{ name: 'Yangtze', type: 'LineString', coordinates: [[0, 0], [8, 0]] }] }, display, (x, z) => [x, z]);
  const mesh = layer.group.children[0] as THREE.Mesh;
  const positions = mesh.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) expect(positions.getY(i)).toBeCloseTo(profile.waterHeights[0] + .012);
  layer.dispose();
});
