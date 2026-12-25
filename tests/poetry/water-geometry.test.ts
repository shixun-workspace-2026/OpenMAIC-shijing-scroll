import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createWaterGeometryLayer, riverDisplayTier } from '@/lib/poetry/water-geometry';

describe('3D poetry-map water geometry', () => {
  it('classifies the named trunk and regional rivers for scale-aware display', () => {
    expect(riverDisplayTier('Yangtze')).toBe('main');
    expect(riverDisplayTier('Huang')).toBe('main');
    expect(riverDisplayTier('Jinsha')).toBe('regional');
    expect(riverDisplayTier('Uncatalogued river')).toBe('local');
  });

  it('builds draped river ribbons and lake water while retaining island holes', () => {
    const water = {
      rivers: [
        {
          name: 'Yangtze',
          type: 'LineString' as const,
          coordinates: [
            [0, 0],
            [3, 0],
            [5, 2],
          ],
        },
      ],
      lakes: [
        {
          name: 'Test Lake',
          type: 'Polygon' as const,
          coordinates: [
            [
              [0, 0],
              [8, 0],
              [8, 8],
              [0, 8],
              [0, 0],
            ],
            [
              [3, 3],
              [3, 5],
              [5, 5],
              [5, 3],
              [3, 3],
            ],
          ],
        },
      ],
    };
    const terrain = { at: (x: number, z: number) => x * 0.001 + z * 0.002 };
    const project = (lng: number, lat: number) => [lng, lat] as const;
    const layer = createWaterGeometryLayer(water, terrain, project);

    const riverMesh = layer.group.children.find((child) => child.name === 'Yangtze-surface');
    const lakeMesh = layer.group.children.find((child) => child.name === 'Test Lake-surface');
    expect(riverMesh).toBeDefined();
    expect(lakeMesh).toBeDefined();
    expect(layer.group.children.some((child) => child.name.endsWith('-bank'))).toBe(false);

    const river = riverMesh as THREE.Mesh;
    expect(river.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(river.geometry.getAttribute('uv').count).toBe(
      river.geometry.getAttribute('position').count,
    );
    const riverMaterial = river.material as THREE.ShaderMaterial;
    expect(riverMaterial.uniforms.uNormalMap0.value).toBeInstanceOf(THREE.DataTexture);
    expect(riverMaterial.uniforms.uNormalMap1.value).toBeInstanceOf(THREE.DataTexture);
    expect(riverMaterial.uniforms.uNormalMap0.value).not.toBe(
      riverMaterial.uniforms.uNormalMap1.value,
    );
    expect(riverMaterial.uniforms.uFlowDirection.value).toEqual(new THREE.Vector2(1, 0));
    const riverPositions = river.geometry.getAttribute('position');
    expect((riverPositions.getX(0) + riverPositions.getX(1)) / 2).toBeGreaterThan(
      (riverPositions.getX(riverPositions.count - 2) +
        riverPositions.getX(riverPositions.count - 1)) /
        2,
    );
    expect(riverPositions.getY(0)).toBeCloseTo(riverPositions.getY(1), 8);
    layer.update(2.5);
    expect(riverMaterial.uniforms.uTime.value).toBe(2.5);
    layer.update(3.5, true);
    expect(riverMaterial.uniforms.uTime.value).toBe(0);

    const lakeGeometry = (lakeMesh as THREE.Mesh).geometry;
    expect(lakeGeometry.getAttribute('uv').count).toBe(lakeGeometry.getAttribute('position').count);
    const position = lakeGeometry.getAttribute('position');
    const index = lakeGeometry.getIndex()!;
    let area = 0;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      const ax = position.getX(a),
        az = position.getZ(a);
      const bx = position.getX(b),
        bz = position.getZ(b);
      const cx = position.getX(c),
        cz = position.getZ(c);
      area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
    }
    expect(area).toBeCloseTo(60, 5);

    for (const child of layer.group.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const values = child.geometry.getAttribute('position').array;
      expect(Array.from(values).every(Number.isFinite)).toBe(true);
    }
    layer.dispose();
    expect(layer.group.children).toHaveLength(0);
  });

  it('creates usable geometry from the current China river and lake vectors', () => {
    const water = JSON.parse(
      readFileSync(resolve('public/poetry/geo/china-water.json'), 'utf8'),
    ) as {
      rivers: Array<{
        name: string;
        type: 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
        coordinates: number[][] | number[][][] | number[][][][];
      }>;
      lakes: Array<{
        name: string;
        type: 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
        coordinates: number[][] | number[][][] | number[][][][];
      }>;
    };
    const terrain = { at: () => 0.2 };
    const project = (lng: number, lat: number) => [lng * 0.8, lat * 0.8] as const;
    const layer = createWaterGeometryLayer(water, terrain, project);
    const riverSurfaces = layer.group.children.filter((child) => child.name.endsWith('-surface'));
    const lakeNames = new Set(water.lakes.map((lake) => lake.name));
    const lakeSurfaces = layer.group.children.filter((child) => {
      const name = child.name.replace(/-surface$/u, '');
      return child.name.endsWith('-surface') && lakeNames.has(name);
    });

    expect(riverSurfaces.length).toBeGreaterThanOrEqual(water.rivers.length);
    expect(lakeSurfaces).toHaveLength(water.lakes.length);
    for (const child of layer.group.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      expect(Array.from(child.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(
        true,
      );
    }
    layer.dispose();
  });
});
