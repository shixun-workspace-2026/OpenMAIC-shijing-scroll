import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  decodeTerrain,
  TERRAIN_COLS,
  TERRAIN_ROWS,
  TERRAIN_WIDTH,
  TERRAIN_DEPTH,
  type TerrainPatch,
  decodeTerrainContext,
  CONTEXT_UV_ORIGIN,
  CONTEXT_UV_SCALE,
} from '@/lib/poetry/terrain-height';

const bytes = readFileSync(resolve('public/poetry/geo/terrain/heights.bin'));
const terrain = decodeTerrain(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);

describe('continuous surrounding terrain', () => {
  const contextBytes = readFileSync(resolve('public/poetry/geo/terrain/context-heights.bin'));
  const context = decodeTerrainContext(
    contextBytes.buffer.slice(
      contextBytes.byteOffset,
      contextBytes.byteOffset + contextBytes.byteLength,
    ),
  );

  it('aligns global Mercator relief with both corners of the detailed atlas', () => {
    const corners = [
      [-TERRAIN_WIDTH / 2, TERRAIN_DEPTH / 2, CONTEXT_UV_ORIGIN[0], CONTEXT_UV_ORIGIN[1]],
      [
        TERRAIN_WIDTH / 2,
        -TERRAIN_DEPTH / 2,
        CONTEXT_UV_ORIGIN[0] + CONTEXT_UV_SCALE[0],
        CONTEXT_UV_ORIGIN[1] - CONTEXT_UV_SCALE[1],
      ],
    ];
    for (const [x, z, u, v] of corners) {
      expect((x - context.centerX) / context.width + 0.5).toBeCloseTo(u, 10);
      expect((z - context.centerZ) / context.depth + 0.5).toBeCloseTo(v, 10);
    }
  });

  it('extends the same height scale beyond every atlas edge', () => {
    expect(context.width).toBeGreaterThan(TERRAIN_WIDTH * 5);
    expect(context.depth).toBeGreaterThan(TERRAIN_DEPTH * 5);
    for (const [x, z] of [
      [-55, 0],
      [55, 0],
      [0, -45],
      [0, 45],
    ]) {
      expect(context.at(x, z)).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(context.at(x, z))).toBe(true);
    }
    expect(context.at(65, 10)).toBeLessThan(0.02); // Open Pacific sea level.
  });
});

// Evaluate each edge independently, including the intermediate fine vertices.
function edge(patch: TerrainPatch, vertical: boolean, end: boolean, t: number) {
  const n = patch.segments;
  const values = Array.from(
    { length: n + 1 },
    (_, k) => patch.heights[vertical ? k * (n + 1) + (end ? n : 0) : (end ? n * (n + 1) : 0) + k],
  );
  const index = Math.min(n - 1, Math.floor(t * n));
  const fraction = t * n - index;
  return values[index] * (1 - fraction) + values[index + 1] * fraction;
}

describe('offline poetry terrain', () => {
  function worldPoint(lng: number, lat: number): [number, number] {
    const mercatorY = (value: number) => Math.log(Math.tan(Math.PI / 4 + (value * Math.PI) / 360));
    const minY = mercatorY(17.2);
    const maxY = mercatorY(54);
    const px = 42 + ((lng - 72.5) / (136 - 72.5)) * (1000 - 84);
    const py = 34 + ((maxY - mercatorY(lat)) / (maxY - minY)) * (760 - 68);
    return [(px - 500) * 0.085, (py - 380) * 0.085];
  }

  it('lowers the Yangtze pilot corridor into the surrounding terrain', () => {
    const [riverX, riverZ] = worldPoint(109.46, 31.01);
    const [northX, northZ] = worldPoint(109.46, 31.16);
    const [southX, southZ] = worldPoint(109.46, 30.86);

    const riverBed = terrain.metres(riverX, riverZ);
    const northBank = terrain.metres(northX, northZ);
    const southBank = terrain.metres(southX, southZ);

    expect(riverBed).toBeLessThan(northBank);
    expect(riverBed).toBeLessThan(southBank);
    expect(riverBed).toBeLessThan(400);
  });

  it('ships the complete grid and six refined patches with finite nonnegative heights', () => {
    expect(terrain.patches).toHaveLength(TERRAIN_COLS * TERRAIN_ROWS);
    expect(terrain.patches.filter((patch) => patch.segments === 192)).toHaveLength(6);
    for (const patch of terrain.patches) {
      expect(patch.heights.length).toBe((patch.segments + 1) ** 2);
      expect(patch.heights.every((h) => Number.isFinite(h) && h >= 0)).toBe(true);
    }
  });

  it('keeps both sides of every patch seam joined, including coarse-to-fine edges', () => {
    for (const patch of terrain.patches) {
      for (const vertical of [true, false]) {
        const col = patch.col + (vertical ? 1 : 0);
        const row = patch.row + (vertical ? 0 : 1);
        if (col >= TERRAIN_COLS || row >= TERRAIN_ROWS) continue;
        const next = terrain.patches[row * TERRAIN_COLS + col];
        for (let k = 0; k <= 192; k++) {
          expect(
            Math.abs(edge(patch, vertical, true, k / 192) - edge(next, vertical, false, k / 192)),
          ).toBeLessThan(0.000001);
        }
      }
    }
  });

  it('places sampled route points on the actual Three.js triangles at both resolutions', () => {
    for (const segments of [64, 192]) {
      const patch = terrain.patches.find((item) => item.segments === segments)!;
      const geometry = new THREE.PlaneGeometry(
        TERRAIN_WIDTH / TERRAIN_COLS,
        TERRAIN_DEPTH / TERRAIN_ROWS,
        segments,
        segments,
      );
      const position = geometry.getAttribute('position');
      patch.heights.forEach((h, i) => position.setZ(i, h));
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(
        ((patch.col + 0.5) / TERRAIN_COLS - 0.5) * TERRAIN_WIDTH,
        0,
        ((patch.row + 0.5) / TERRAIN_ROWS - 0.5) * TERRAIN_DEPTH,
      );
      mesh.updateMatrixWorld();
      for (const [u, v] of [
        [0.231, 0.374],
        [0.634, 0.723],
        [0.82, 0.12],
      ]) {
        const x = ((patch.col + u) / TERRAIN_COLS - 0.5) * TERRAIN_WIDTH;
        const z = ((patch.row + v) / TERRAIN_ROWS - 0.5) * TERRAIN_DEPTH;
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(mesh)[0];
        expect(hit).toBeDefined();
        expect(terrain.at(x, z)).toBeCloseTo(hit.point.y, 5);
      }
      geometry.dispose();
      mesh.material.dispose();
    }
  });

  it('clamps outside the atlas and rejects truncated grids', () => {
    expect(terrain.at(-TERRAIN_WIDTH, -TERRAIN_DEPTH)).toBe(
      terrain.at(-TERRAIN_WIDTH / 2, -TERRAIN_DEPTH / 2),
    );
    expect(terrain.at(TERRAIN_WIDTH, TERRAIN_DEPTH)).toBe(
      terrain.at(TERRAIN_WIDTH / 2, TERRAIN_DEPTH / 2),
    );
    expect(() => decodeTerrain(new ArrayBuffer(128))).toThrow('Invalid terrain grid length');
    expect(() =>
      decodeTerrain(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength - 2)),
    ).toThrow('Invalid terrain grid length');
  });
});
