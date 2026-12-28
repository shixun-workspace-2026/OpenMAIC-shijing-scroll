import { sampleTerrainHeight, TERRAIN_COLS, TERRAIN_ROWS, TERRAIN_WIDTH, TERRAIN_DEPTH, type Terrain } from './terrain-height';
import { SKIFF_HALF_WIDTH, SKIFF_HALF_LENGTH } from './skiff-placement';
import { insideLandmark, type LandmarkObstacle } from './landmark-access';
import type { SkiffNavigationProfile } from './skiff-navigation';
import { Vector2 } from 'three';

const CELL = .75;
const FEATHER = .4;
// Enough for the coarse mesh triangle containing a hull corner, not just the exact corner point.
const MESH_MARGIN = .25;

interface ChannelStamp {
  x: number; z: number; y: number; nextX: number; nextZ: number; nextY: number;
  cos: number; sin: number; halfWidth: number; halfLength: number; waterWidth: number;
}

export interface RiverNavigationTerrain extends Terrain {
  waterAt(x: number, z: number): number;
  waterWidthAt(x: number, z: number, width: number): number;
  setChannels(profiles: readonly SkiffNavigationProfile[], protectedSites?: readonly LandmarkObstacle[], lakeSites?: readonly LandmarkObstacle[]): void;
}

/** Reversible presentation terrain. Original DEM heights/metres and geography remain immutable. */
export function createRiverNavigationTerrain(base: Terrain): RiverNavigationTerrain {
  const patches = [...base.patches];
  let buckets = new Map<string, ChannelStamp[]>();
  let bounds: { minX: number; minZ: number; maxX: number; maxZ: number } | null = null;
  const key = (x: number, z: number) => `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;

  const waterSample = (x: number, z: number) => {
    let best: { distance: number; height: number; width: number } | undefined;
    for (const stamp of buckets.get(key(x, z)) ?? []) {
      const px = x - stamp.x, pz = z - stamp.z;
      const lx = px * stamp.cos - pz * stamp.sin, lz = px * stamp.sin + pz * stamp.cos;
      if (Math.abs(lx) > stamp.halfWidth + FEATHER || Math.abs(lz) > stamp.halfLength + FEATHER) continue;
      const dx = stamp.nextX - stamp.x, dz = stamp.nextZ - stamp.z;
      const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / Math.max(1e-9, dx * dx + dz * dz)));
      const distance = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
      if (!best || distance < best.distance) best = {
        distance, height: stamp.y + (stamp.nextY - stamp.y) * t, width: stamp.waterWidth,
      };
    }
    return best;
  };

  const result: RiverNavigationTerrain = {
    patches,
    at: (x: number, z: number) => sampleTerrainHeight(patches, x, z),
    metres: base.metres,
    waterAt: (x: number, z: number) => {
      const sample = waterSample(x, z);
      if (!sample) return result.at(x, z);
      const t = Math.max(0, Math.min(1, (Math.sqrt(sample.distance) - .03) / .15));
      const blend = 1 - t * t * (3 - 2 * t);
      return result.at(x, z) + (sample.height - result.at(x, z)) * blend;
    },
    waterWidthAt: (x: number, z: number, width: number) => {
      const sample = waterSample(x, z);
      if (!sample) return width;
      // A nearby tributary must not become a broad slab just because it enters the valley stencil.
      const t = Math.max(0, Math.min(1, (Math.sqrt(sample.distance) - .03) / .15));
      return width + (Math.max(width, sample.width) - width) * (1 - t * t * (3 - 2 * t));
    },
    setChannels(profiles: readonly SkiffNavigationProfile[], protectedSites: readonly LandmarkObstacle[] = [], lakeSites: readonly LandmarkObstacle[] = []) {
      buckets = new Map(); bounds = null;
      // The uploaded lotus water scene needs a level bed. Only lower the exaggerated display
      // relief under the active symbol; the source DEM and real elevation queries stay intact.
      const lakeBeds = lakeSites.map(site => ({ ...site, level: base.at(site.x, site.z) - .04 }));
      for (const site of lakeBeds) {
        const radius = Math.hypot(site.halfWidth, site.halfDepth) + .5;
        const box = { minX: site.x - radius, maxX: site.x + radius, minZ: site.z - radius, maxZ: site.z + radius };
        if (!bounds) bounds = box;
        else { bounds.minX = Math.min(bounds.minX, box.minX); bounds.maxX = Math.max(bounds.maxX, box.maxX);
          bounds.minZ = Math.min(bounds.minZ, box.minZ); bounds.maxZ = Math.max(bounds.maxZ, box.maxZ); }
      }
      for (const profile of profiles) for (let i = 0; i < profile.points.length; i++) {
        const p = profile.points[i], next = profile.points[Math.min(i + 1, profile.points.length - 1)];
        const stamp: ChannelStamp = {
          x: p.x, z: p.z, y: profile.waterHeights[i], nextX: next.x, nextZ: next.z,
          nextY: profile.waterHeights[Math.min(i + 1, profile.waterHeights.length - 1)],
          cos: Math.cos(profile.headings[i]), sin: Math.sin(profile.headings[i]),
          halfWidth: SKIFF_HALF_WIDTH * profile.scale + MESH_MARGIN,
          halfLength: SKIFF_HALF_LENGTH * profile.scale + MESH_MARGIN,
          waterWidth: 2 * (SKIFF_HALF_WIDTH * profile.scale + .08),
        };
        const rx = Math.abs(stamp.cos) * stamp.halfWidth + Math.abs(stamp.sin) * stamp.halfLength + FEATHER * 1.5;
        const rz = Math.abs(stamp.sin) * stamp.halfWidth + Math.abs(stamp.cos) * stamp.halfLength + FEATHER * 1.5;
        const box = { minX: p.x - rx, maxX: p.x + rx, minZ: p.z - rz, maxZ: p.z + rz };
        if (!bounds) bounds = { ...box };
        else { bounds.minX = Math.min(bounds.minX, box.minX); bounds.maxX = Math.max(bounds.maxX, box.maxX);
          bounds.minZ = Math.min(bounds.minZ, box.minZ); bounds.maxZ = Math.max(bounds.maxZ, box.maxZ); }
        for (let x = Math.floor(box.minX / CELL); x <= Math.floor(box.maxX / CELL); x++)
          for (let z = Math.floor(box.minZ / CELL); z <= Math.floor(box.maxZ / CELL); z++) {
            const id = `${x}:${z}`, entries = buckets.get(id);
            if (entries) entries.push(stamp); else buckets.set(id, [stamp]);
          }
      }
      const point = new Vector2();
      for (let index = 0; index < base.patches.length; index++) {
        const original = base.patches[index];
        patches[index] = original;
        const x0 = (original.col / TERRAIN_COLS - .5) * TERRAIN_WIDTH;
        const z0 = (original.row / TERRAIN_ROWS - .5) * TERRAIN_DEPTH;
        const width = TERRAIN_WIDTH / TERRAIN_COLS, depth = TERRAIN_DEPTH / TERRAIN_ROWS;
        if (!bounds || x0 > bounds.maxX || x0 + width < bounds.minX || z0 > bounds.maxZ || z0 + depth < bounds.minZ) continue;
        const heights = original.heights.slice();
        let changed = false;
        for (let row = 0; row <= original.segments; row++) for (let col = 0; col <= original.segments; col++) {
          const x = x0 + col / original.segments * width, z = z0 + row / original.segments * depth;
          const stamps = buckets.get(key(x, z));
          if (!stamps && !lakeBeds.length) continue;
          point.set(x, z);
          const vertex = row * (original.segments + 1) + col, h = original.heights[vertex];
          let nextHeight = h;
          for (const site of lakeBeds) {
            // Mesh-cell allowance prevents an untouched triangle from cutting through the rim.
            const px = x - site.x, pz = z - site.z, cos = Math.cos(site.yaw), sin = Math.sin(site.yaw);
            const radius = Math.hypot((px * cos - pz * sin) / (site.halfWidth + .22),
              (px * sin + pz * cos) / (site.halfDepth + .22));
            const t = Math.max(0, Math.min(1, (radius - 1) / .6));
            const influence = 1 - t * t * (3 - 2 * t);
            nextHeight = Math.min(nextHeight, h + (Math.min(h, site.level) - h) * influence);
          }
          const protectedByLandmark = protectedSites.some(site => insideLandmark(point, site, .06));
          for (const stamp of protectedByLandmark ? [] : stamps ?? []) {
            const px = x - stamp.x, pz = z - stamp.z;
            const lx = px * stamp.cos - pz * stamp.sin, lz = px * stamp.sin + pz * stamp.cos;
            const edge = Math.max(0, Math.abs(lx) - stamp.halfWidth, Math.abs(lz) - stamp.halfLength);
            if (edge >= FEATHER) continue;
            const t = edge / FEATHER, influence = 1 - t * t * (3 - 2 * t);
            nextHeight = Math.min(nextHeight, h + (Math.min(h, stamp.y - .11) - h) * influence);
          }
          if (nextHeight < h - 1e-6) { heights[vertex] = nextHeight; changed = true; }
        }
        if (changed) patches[index] = { ...original, heights };
      }
    },
  };
  return result;
}
