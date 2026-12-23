import type { GeoLandmarkEntry } from '@/lib/poetry/geo-gazetteer';

export interface TerrainZoneSpec {
  readonly id: string;
  readonly name: string;
  readonly tier: 'plateau' | 'highland' | 'hill' | 'basin';
  readonly points: readonly (readonly [number, number])[];
}

export interface MountainRidgeSpec {
  readonly id: string;
  readonly name: string;
  readonly weight: 'major' | 'secondary';
  readonly coords: readonly (readonly [number, number])[];
}

export interface StarMarkerPoint {
  readonly entry: GeoLandmarkEntry;
  readonly x: number;
  readonly y: number;
}

export interface StarCluster {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly items: readonly StarMarkerPoint[];
}

/**
 * China's three-tier topographic landform zones in (lng, lat) coordinates,
 * rendered as Song-dynasty blue-green mineral washes clipped inside China's border.
 */
export const TERRAIN_ELEVATION_ZONES: readonly TerrainZoneSpec[] = [
  // First tier: Qinghai-Tibet Plateau (highest cool celadon-mineral tone)
  {
    id: 'tier1-qingzang',
    name: '青藏高原',
    tier: 'plateau',
    points: [
      [78.5, 35.8],
      [85.0, 37.2],
      [94.5, 38.6],
      [101.8, 36.8],
      [103.2, 32.5],
      [100.5, 28.0],
      [95.0, 27.8],
      [88.5, 28.0],
      [81.0, 30.2],
      [77.5, 33.0],
    ],
  },
  // Second tier: Loess Plateau & Inner Mongolia highland
  {
    id: 'tier2-loess',
    name: '黄土高原与秦晋山地',
    tier: 'highland',
    points: [
      [103.5, 38.8],
      [112.5, 40.8],
      [114.6, 37.8],
      [113.2, 34.4],
      [106.8, 33.4],
      [103.2, 35.4],
    ],
  },
  // Second tier: Yunnan-Guizhou Plateau
  {
    id: 'tier2-yungui',
    name: '云贵高原',
    tier: 'highland',
    points: [
      [98.6, 26.8],
      [104.2, 28.2],
      [109.2, 27.6],
      [108.5, 24.0],
      [103.5, 22.8],
      [99.0, 23.8],
    ],
  },
  // Second tier: Tianshan & Altai western mountain belt
  {
    id: 'tier2-tianshan',
    name: '天山山系',
    tier: 'highland',
    points: [
      [75.2, 40.8],
      [84.0, 44.2],
      [93.5, 43.2],
      [92.5, 41.2],
      [82.0, 41.0],
      [75.8, 39.2],
    ],
  },
  // Eastern hills: Jiangnan / Wuyi / Nanling poetic hills
  {
    id: 'tier3-southeast-hills',
    name: '江南与东南丘陵',
    tier: 'hill',
    points: [
      [111.5, 29.0],
      [118.2, 30.2],
      [121.0, 28.5],
      [119.2, 25.0],
      [114.8, 23.6],
      [109.8, 24.8],
    ],
  },
  // Northeast: Greater Khingan & Changbai ridges
  {
    id: 'tier3-northeast',
    name: '兴安岭与长白山',
    tier: 'hill',
    points: [
      [118.8, 49.5],
      [124.2, 51.8],
      [126.2, 46.8],
      [120.5, 43.2],
      [117.5, 44.5],
    ],
  },
  // Warm lowland basins for subtle relief contrast (Sichuan & North China Plain)
  {
    id: 'basin-sichuan',
    name: '四川盆地',
    tier: 'basin',
    points: [
      [103.6, 31.4],
      [107.6, 31.8],
      [108.2, 29.4],
      [105.0, 28.6],
      [103.2, 29.8],
    ],
  },
  {
    id: 'basin-huabei',
    name: '华北与江淮平原',
    tier: 'basin',
    points: [
      [114.8, 39.6],
      [119.8, 35.8],
      [121.2, 31.2],
      [115.6, 30.8],
      [113.8, 34.8],
    ],
  },
];

/**
 * 2.5D shaded mountain ridgelines (sunlit NW stroke + shaded SE stroke)
 * aligned to projectChina(lng, lat).
 */
export const MOUNTAIN_RIDGELINES: readonly MountainRidgeSpec[] = [
  {
    id: 'ridge-himalaya',
    name: '喜马拉雅山脉',
    weight: 'major',
    coords: [
      [79.2, 31.2],
      [83.5, 29.4],
      [87.5, 28.0],
      [92.0, 28.3],
      [95.5, 29.4],
    ],
  },
  {
    id: 'ridge-kunlun',
    name: '昆仑山脉',
    weight: 'major',
    coords: [
      [77.0, 36.6],
      [82.5, 36.2],
      [88.5, 36.8],
      [94.5, 36.0],
      [99.2, 34.8],
    ],
  },
  {
    id: 'ridge-tianshan',
    name: '天山山脉',
    weight: 'major',
    coords: [
      [76.2, 40.6],
      [81.5, 42.6],
      [86.8, 43.4],
      [92.5, 42.8],
    ],
  },
  {
    id: 'ridge-qilian',
    name: '祁连山脉',
    weight: 'major',
    coords: [
      [94.8, 39.2],
      [98.6, 38.2],
      [102.4, 37.1],
    ],
  },
  {
    id: 'ridge-hengduan',
    name: '横断山脉',
    weight: 'major',
    coords: [
      [98.8, 31.6],
      [99.6, 29.2],
      [100.3, 26.8],
    ],
  },
  {
    id: 'ridge-qinling',
    name: '秦岭',
    weight: 'major',
    coords: [
      [104.8, 34.1],
      [107.8, 33.9],
      [110.6, 33.7],
      [112.4, 33.5],
    ],
  },
  {
    id: 'ridge-taihang',
    name: '太行山',
    weight: 'major',
    coords: [
      [115.4, 40.0],
      [114.2, 38.0],
      [113.6, 36.2],
      [113.1, 35.1],
    ],
  },
  {
    id: 'ridge-khingan',
    name: '大兴安岭',
    weight: 'secondary',
    coords: [
      [123.0, 51.8],
      [121.4, 48.2],
      [119.8, 45.2],
      [118.0, 42.8],
    ],
  },
  {
    id: 'ridge-wuyi',
    name: '武夷山',
    weight: 'secondary',
    coords: [
      [118.4, 28.4],
      [117.6, 27.1],
      [116.5, 25.8],
    ],
  },
  {
    id: 'ridge-nanling',
    name: '南岭',
    weight: 'secondary',
    coords: [
      [110.5, 25.4],
      [113.2, 25.2],
      [115.6, 25.1],
    ],
  },
];

/**
 * Screen-space greedy clustering for ambient poetry star markers.
 * At deep zoom (scale >= 2.25) every landmark renders individually.
 */
export function clusterStarMarkers(
  markers: readonly StarMarkerPoint[],
  scale: number,
  screenRadiusPx = 28,
): readonly StarCluster[] {
  if (markers.length === 0) return [];
  if (scale >= 2.25) {
    return markers.map((m) => ({
      id: `single-${m.entry.id}`,
      x: m.x,
      y: m.y,
      items: [m],
    }));
  }

  const mapRadius = screenRadiusPx / Math.max(scale, 0.85);
  const visited = new Uint8Array(markers.length);
  const clusters: StarCluster[] = [];

  for (let i = 0; i < markers.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const seed = markers[i];
    const group: StarMarkerPoint[] = [seed];
    let sumX = seed.x;
    let sumY = seed.y;

    for (let j = i + 1; j < markers.length; j++) {
      if (visited[j]) continue;
      const cand = markers[j];
      const cx = sumX / group.length;
      const cy = sumY / group.length;
      if (Math.hypot(cand.x - cx, cand.y - cy) <= mapRadius) {
        visited[j] = 1;
        group.push(cand);
        sumX += cand.x;
        sumY += cand.y;
      }
    }

    clusters.push({
      id: group.length === 1 ? `single-${seed.entry.id}` : `cluster-${seed.entry.id}-${group.length}`,
      x: sumX / group.length,
      y: sumY / group.length,
      items: group,
    });
  }

  return clusters;
}
