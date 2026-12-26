import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clearRiverBerth, insideLandmark, skiffOverlapsLandmark, type LandmarkObstacle } from '@/lib/poetry/landmark-access';
import { SKIFF_HULL_RADIUS, SKIFF_BERTH_MAX_SCALE, SKIFF_HALF_WIDTH, SKIFF_HALF_LENGTH, SKIFF_MOORING_CLEARANCE, skiffRenderScale } from '@/lib/poetry/skiff-placement';
import { buildRiverSnappedPoints, buildTerrainAwareRoute } from '@/lib/poetry/terrain-route';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { projectChina } from '@/components/poetry/china-scroll-map';
import { decodeTerrain } from '@/lib/poetry/terrain-height';
import { classifyRouteTravelMode } from '@/lib/poetry/map-exploration';
import type { WaterGeometryData } from '@/lib/poetry/water-geometry';

const terrain = { at: () => 0, metres: () => 0 };
const project = (x: number, z: number) => [x, z] as const;
const building: LandmarkObstacle = { id: 'city', x: 4, z: 0, halfWidth: .4, halfDepth: .3, yaw: -.2 };
const water: WaterGeometryData = { rivers: [{ name: 'river', type: 'LineString', coordinates: [[0, 0], [8, 0]] }], lakes: [] };

describe('full-hull water berths beside map buildings', () => {
  it('brings a boat alongside the quay instead of leaving a full boat-length of empty water', () => {
    const quay: LandmarkObstacle = { ...building, x: 0, z: 0, yaw: 0 };
    const rivers = [[new THREE.Vector2(-3, .9), new THREE.Vector2(3, .9)]];
    const berth = clearRiverBerth(new THREE.Vector2(0, 0), rivers, [quay])!;
    expect(berth).not.toBeNull();
    expect(Math.abs(berth.x)).toBeLessThan(.1);
    expect(berth.distanceTo(new THREE.Vector2())).toBeLessThan(1);
  });
  it('snaps distinct nearby points to the interior of a coarse river segment', () => {
    const route = buildRiverSnappedPoints({ wx: 2, wz: 0 }, { wx: 2.5, wz: 0 }, water, project);
    expect(route).not.toBeNull();
    expect(route![0].distanceTo(new THREE.Vector2(2, 0))).toBeLessThan(.001);
    expect(route!.at(-1)!.distanceTo(new THREE.Vector2(2.5, 0))).toBeLessThan(.001);
  });
  it('reserves room for the entire boat rather than only its centre point', () => {
    const rivers = [[new THREE.Vector2(0, 0), new THREE.Vector2(8, 0)]];
    const berth = clearRiverBerth(new THREE.Vector2(4, 0), rivers, [building])!;
    expect(berth).not.toBeNull(); expect(berth.y).toBe(0);
    expect(skiffOverlapsLandmark(berth, Math.PI / 2, building)).toBe(false);
    expect(SKIFF_MOORING_CLEARANCE).toBeGreaterThan(SKIFF_HULL_RADIUS * SKIFF_BERTH_MAX_SCALE);
  });
  it('keeps the actual oriented hull clear at every camera zoom without shifting its berth', () => {
    const route = buildTerrainAwareRoute({ wx: 0, wz: 0 }, { wx: 4, wz: 0 }, 'boat', terrain, water, project, [building]);
    const berth = route.curve.getPointAt(1);
    const tangent = route.curve.getTangentAt(1), yaw = Math.atan2(tangent.x, tangent.z);
    for (const distance of [5, 15, 25, 40, 100]) for (const turn of [-Math.PI / 12, 0, Math.PI / 12]) {
      const scale = skiffRenderScale(distance, SKIFF_BERTH_MAX_SCALE), angle = yaw + turn;
      for (let x = -1; x <= 1; x += .2) for (let z = -1; z <= 1; z += .2) {
        const lx = x * SKIFF_HALF_WIDTH * scale, lz = z * SKIFF_HALF_LENGTH * scale;
        const p = new THREE.Vector2(berth.x + lx * Math.cos(angle) + lz * Math.sin(angle), berth.z - lx * Math.sin(angle) + lz * Math.cos(angle));
        expect(insideLandmark(p, building)).toBe(false);
      }
    }
    expect(Math.abs(berth.z)).toBeLessThan(.001);
  });
  it('keeps the actual Li Bai Xunyang arrival on the mapped water, clear of its landmark footprint', () => {
    const analysis = itineraryToGeographyAnalysis(findPoetItinerary('李白')!);
    const toIndex = analysis.places.findIndex(p => p.ancientName.includes('浔阳'));
    const leg = analysis.routes.find(r => r.toIndex === toIndex)!;
    const from = analysis.places[leg.fromIndex], to = analysis.places[leg.toIndex];
    const world = (lng: number, lat: number) => {
      const [x, z] = projectChina(lng, lat); return [(x - 500) * .085, (z - 380) * .085] as const;
    };
    const [ax, az] = world(from.lng!, from.lat!), [bx, bz] = world(to.lng!, to.lat!);
    const site = { ...mapLandmarkForPlace(to)!.access!, id: to.id, x: bx, z: bz };
    const mode = classifyRouteTravelMode(leg, from, to);
    expect(mode).toBe('boat');
    const rivers = JSON.parse(readFileSync('public/poetry/geo/china-water.json', 'utf8')) as WaterGeometryData;
    const heights = readFileSync('public/poetry/geo/terrain/heights.bin');
    const dem = decodeTerrain(Uint8Array.from(heights).buffer);
    const route = buildTerrainAwareRoute({ wx: ax, wz: az }, { wx: bx, wz: bz }, mode, dem, rivers, world, [site]);
    const p = route.curve.getPointAt(1);
    const tangent = route.curve.getTangentAt(1);
    expect(skiffOverlapsLandmark(new THREE.Vector2(p.x, p.z), Math.atan2(tangent.x, tangent.z), site)).toBe(false);
    // Previous circle used max sailing scale 1.48 and pushed this station well out into the river.
    expect(new THREE.Vector2(p.x - bx, p.z - bz).length()).toBeLessThan(1.2);
    expect(route.elevation.onWater.at(-1)).toBe(1);
    expect(route.snappedToRiver).toBe(true);
  });
});
