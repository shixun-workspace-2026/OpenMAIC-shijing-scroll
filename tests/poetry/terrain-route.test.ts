import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildRiverSnappedPoints,
  buildTerrainAwareRoute,
  buildValleyTerrainPoints,
  isOccludedByForegroundTerrain,
  isOnWaterAt,
  sampleGradeAt,
  type RouteTerrainSampler,
} from '@/lib/poetry/terrain-route';
import type { WaterGeometryData } from '@/lib/poetry/water-geometry';

const identityProject = (lng: number, lat: number) => [lng, lat] as const;

describe('terrain-aware route pathing & occlusion', () => {
  it('snaps waterway routes along curved river bends instead of straight overland cuts', () => {
    const water: WaterGeometryData = {
      lakes: [],
      rivers: [
        {
          name: 'Chang Jiang',
          type: 'LineString',
          coordinates: [
            [0, 0],
            [1, 1.4],
            [2, 1.8],
            [3, 1.4],
            [4, 0],
          ],
        },
      ],
    };

    const snapped = buildRiverSnappedPoints(
      { wx: 0.05, wz: 0.05 },
      { wx: 3.95, wz: -0.05 },
      water,
      identityProject,
    );
    expect(snapped).not.toBeNull();
    const maxBendZ = Math.max(...snapped!.map((p) => p.y));
    expect(maxBendZ).toBeGreaterThan(1.3);
  });

  it('skirts a tall central mountain peak via lower flanking valleys', () => {
    // Tall 2,400m conical peak centered directly on the straight line at (3, 0)
    const peakTerrain: RouteTerrainSampler = {
      metres: (x, z) => {
        const d2 = (x - 3) ** 2 + z ** 2;
        return 300 + 2200 * Math.exp(-d2 / 0.85);
      },
      at: (x, z) => {
        const m = 300 + 2200 * Math.exp(-((x - 3) ** 2 + z ** 2) / 0.85);
        return m * 0.0005;
      },
    };

    const straightMidElev = peakTerrain.metres(3, 0);
    const valleyPts = buildValleyTerrainPoints(
      { wx: 0, wz: 0 },
      { wx: 6, wz: 0 },
      peakTerrain,
    );
    const maxRouteElev = Math.max(...valleyPts.map((p) => peakTerrain.metres(p.x, p.y)));
    expect(valleyPts.length).toBeGreaterThan(2);
    expect(maxRouteElev).toBeLessThan(straightMidElev - 700);
  });

  it('computes uphill and downhill elevation grades along a mountain ridge', () => {
    // Ridge wall running across x = 3 so the path must climb over it and descend
    const ridgeTerrain: RouteTerrainSampler = {
      metres: (x) => 200 + 1800 * Math.exp(-((x - 3) ** 2) / 1.1),
      at: (x) => (200 + 1800 * Math.exp(-((x - 3) ** 2) / 1.1)) * 0.0005,
    };

    const built = buildTerrainAwareRoute(
      { wx: 0, wz: 0 },
      { wx: 6, wz: 0 },
      'walker',
      ridgeTerrain,
      null,
      identityProject,
    );
    expect(sampleGradeAt(built.elevation, 0.28)).toBeGreaterThan(250);
    expect(sampleGradeAt(built.elevation, 0.72)).toBeLessThan(-250);
  });

  it('detects foreground mountain occlusion between camera and traveler', () => {
    const mountainWall: RouteTerrainSampler = {
      metres: (x, z) => (Math.abs(z - 4) < 1.2 && Math.abs(x) < 3 ? 3200 : 200),
      at: (x, z) => (Math.abs(z - 4) < 1.2 && Math.abs(x) < 3 ? 2.4 : 0.1),
    };

    // Low camera looking past a 2.4-high ridge at z=4 toward traveler at z=0
    expect(
      isOccludedByForegroundTerrain(
        new THREE.Vector3(0, 1.5, 8),
        new THREE.Vector3(0, 0.25, 0),
        mountainWall,
      ),
    ).toBe(true);

    // High camera clearing the ridge cleanly
    expect(
      isOccludedByForegroundTerrain(
        new THREE.Vector3(0, 8, 8),
        new THREE.Vector3(0, 0.25, 0),
        mountainWall,
      ),
    ).toBe(false);
  });

  it('switches from overland walking to boating only once the route meets the river', () => {
    const flatTerrain: RouteTerrainSampler = {
      metres: () => 200,
      at: () => 0.1,
    };
    // River starts at x = 2 and flows east to x = 6, while departure is inland at x = 0, z = 1.4
    const water: WaterGeometryData = {
      lakes: [],
      rivers: [
        {
          name: 'Chang Jiang',
          type: 'LineString',
          coordinates: [
            [2, 0],
            [3, 0],
            [4, 0],
            [5, 0],
            [6, 0],
          ],
        },
      ],
    };

    const built = buildTerrainAwareRoute(
      { wx: 0, wz: 1.4 },
      { wx: 6, wz: 0 },
      'boat',
      flatTerrain,
      water,
      identityProject,
    );
    expect(isOnWaterAt(built.elevation, 0.05)).toBe(false);
    expect(isOnWaterAt(built.elevation, 0.75)).toBe(true);
  });
});
