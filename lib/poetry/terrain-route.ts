import * as THREE from 'three';
import type { RouteTravelMode } from './map-exploration';
import type { WaterGeometryData, WaterProjector } from './water-geometry';
import { avoidLandmarkFootprints, clearRiverBerth, insideLandmark, trimLandmarkMooring, type LandmarkObstacle } from './landmark-access';
import { SKIFF_MOORING_CLEARANCE } from './skiff-placement';

export interface RouteTerrainSampler {
  at(x: number, z: number): number;
  metres(x: number, z: number): number;
}

export interface RouteEndpoint2D {
  readonly wx: number;
  readonly wz: number;
}

export interface RouteElevationProfile {
  readonly grades: Float32Array;
  readonly metres: Float32Array;
  readonly onWater: Uint8Array;
  readonly netDeltaM: number;
  readonly maxClimbGrade: number;
}

const MAX_RIVER_SNAP_DIST = 2.6;
const RIVER_JUNCTION_TOL = 0.55;

function extractRiverPolylines(
  water: WaterGeometryData | null | undefined,
  project: WaterProjector,
): THREE.Vector2[][] {
  if (!water?.rivers?.length) return [];
  const lines: THREE.Vector2[][] = [];
  for (const feature of water.rivers) {
    const rawLines =
      feature.type === 'LineString'
        ? [feature.coordinates as number[][]]
        : feature.type === 'MultiLineString'
          ? (feature.coordinates as number[][][])
          : [];
    for (const raw of rawLines) {
      if (!Array.isArray(raw) || raw.length < 2) continue;
      const pts: THREE.Vector2[] = [];
      for (const coord of raw) {
        if (!Array.isArray(coord) || coord.length < 2) continue;
        const [x, z] = project(coord[0], coord[1]);
        const p = new THREE.Vector2(x, z);
        if (pts.length === 0 || pts[pts.length - 1].distanceToSquared(p) > 1e-8) {
          pts.push(p);
        }
      }
      if (pts.length >= 2) lines.push(pts);
    }
  }
  return lines;
}

/**
 * Snap a waterway route to real river polylines from china-water.json when both
 * endpoints sit near a connected river corridor (e.g. Yangtze, Min, Han, Yellow River).
 */
export function buildRiverSnappedPoints(
  from: RouteEndpoint2D,
  to: RouteEndpoint2D,
  water: WaterGeometryData | null | undefined,
  project: WaterProjector,
): THREE.Vector2[] | null {
  const polylines = extractRiverPolylines(water, project);
  if (polylines.length === 0) return null;

  const startV = new THREE.Vector2(from.wx, from.wz);
  const endV = new THREE.Vector2(to.wx, to.wz);
  const straightDist = startV.distanceTo(endV);
  if (straightDist < 0.25) return null;

  // Build full-resolution river node graph (preserve every bend from china-water.json,
  // matching water-geometry.ts centerline exactly — ~1,100 nodes total, < 1ms Dijkstra).
  const nodes: THREE.Vector2[] = [];
  const adj: { to: number; w: number }[][] = [];
  const lineRanges: { start: number; end: number }[] = [];

  for (const line of polylines) {
    const startIdx = nodes.length;
    let prevIdx = -1;
    for (let i = 0; i < line.length; i++) {
      const pt = line[i];
      if (prevIdx >= 0 && pt.distanceToSquared(nodes[prevIdx]) < 1e-6) {
        continue;
      }
      const idx = nodes.length;
      nodes.push(pt);
      adj.push([]);
      if (prevIdx >= 0) {
        const w = pt.distanceTo(nodes[prevIdx]);
        adj[prevIdx].push({ to: idx, w });
        adj[idx].push({ to: prevIdx, w });
      }
      prevIdx = idx;
    }
    if (nodes.length > startIdx) {
      lineRanges.push({ start: startIdx, end: nodes.length - 1 });
    }
  }
  if (nodes.length < 2) return null;

  // Connect nearby river confluences & split river chunks (e.g. Min -> Yangtze, Han -> Yangtze)
  const junctionTolSq = RIVER_JUNCTION_TOL * RIVER_JUNCTION_TOL;
  for (let a = 0; a < lineRanges.length; a++) {
    for (let b = a + 1; b < lineRanges.length; b++) {
      const endpointsA = [lineRanges[a].start, lineRanges[a].end];
      for (const ia of endpointsA) {
        let bestB = -1;
        let bestD2 = junctionTolSq;
        for (let ib = lineRanges[b].start; ib <= lineRanges[b].end; ib++) {
          const d2 = nodes[ia].distanceToSquared(nodes[ib]);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestB = ib;
          }
        }
        if (bestB >= 0) {
          const w = Math.sqrt(bestD2);
          adj[ia].push({ to: bestB, w });
          adj[bestB].push({ to: ia, w });
        }
      }
      const endpointsB = [lineRanges[b].start, lineRanges[b].end];
      for (const ib of endpointsB) {
        let bestA = -1;
        let bestD2 = junctionTolSq;
        for (let ia = lineRanges[a].start; ia <= lineRanges[a].end; ia++) {
          const d2 = nodes[ib].distanceToSquared(nodes[ia]);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestA = ia;
          }
        }
        if (bestA >= 0) {
          const w = Math.sqrt(bestD2);
          adj[ib].push({ to: bestA, w });
          adj[bestA].push({ to: ib, w });
        }
      }
    }
  }

  // Snap to segment interiors. Nearby berths often share a coarse river vertex but are distinct sites.
  const snap = (point: THREE.Vector2) => {
    let best: { a: number; b: number; p: THREE.Vector2; d: number } | null = null;
    for (const range of lineRanges) for (let i = range.start + 1; i <= range.end; i++) {
      const a = nodes[i - 1], b = nodes[i], delta = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(point.clone().sub(a).dot(delta) / Math.max(delta.lengthSq(), 1e-8), 0, 1);
      const p = a.clone().lerp(b, t), d = p.distanceTo(point);
      if (d < MAX_RIVER_SNAP_DIST && (!best || d < best.d)) best = { a: i - 1, b: i, p, d };
    }
    if (!best) return null;
    const index = nodes.length;
    nodes.push(best.p); adj.push([]);
    for (const next of [best.a, best.b]) {
      const w = nodes[next].distanceTo(best.p);
      adj[index].push({ to: next, w }); adj[next].push({ to: index, w });
    }
    return { ...best, index };
  };
  const startSnap = snap(startV), endSnap = snap(endV);
  if (!startSnap || !endSnap) return null;
  const startNode = startSnap.index, endNode = endSnap.index;
  if (startSnap.a === endSnap.a && startSnap.b === endSnap.b) {
    const w = startSnap.p.distanceTo(endSnap.p);
    adj[startNode].push({ to: endNode, w }); adj[endNode].push({ to: startNode, w });
  }

  // Dijkstra shortest river path from startNode -> endNode
  const n = nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  dist[startNode] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === endNode) break;
    visited[u] = 1;
    for (const edge of adj[u]) {
      const nd = best + edge.w;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = u;
      }
    }
  }

  const riverDist = dist[endNode];
  if (!Number.isFinite(riverDist) || riverDist > straightDist * 2.55) {
    return null;
  }

  const riverChain: THREE.Vector2[] = [];
  for (let cur = endNode; cur >= 0; cur = prev[cur]) {
    riverChain.push(nodes[cur]);
  }
  riverChain.reverse();
  if (riverChain.length < 2) return null;

  // Smoothly connect A -> riverChain -> B without skipping tight river bends near endpoints
  const combined: THREE.Vector2[] = [startV];
  for (const pt of riverChain) {
    if (pt.distanceTo(startV) < 0.06 || pt.distanceTo(endV) < 0.06) continue;
    combined.push(pt);
  }
  combined.push(endV);
  return combined;
}

/**
 * Route an overland journey along natural valleys, foothills, and lowest mountain passes
 * using a fast local rotated corridor grid + Dijkstra over real SRTM elevation (`terrain.metres`).
 */
export function buildValleyTerrainPoints(
  from: RouteEndpoint2D,
  to: RouteEndpoint2D,
  terrain: RouteTerrainSampler,
): THREE.Vector2[] {
  const start = new THREE.Vector2(from.wx, from.wz);
  const end = new THREE.Vector2(to.wx, to.wz);
  const dx = end.x - start.x;
  const dz = end.y - start.y;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.9) return [start, end];

  const ux = dx / dist;
  const uz = dz / dist;
  const px = -uz;
  const pz = ux;

  const cols = Math.min(40, Math.max(16, Math.round(dist * 2.4)));
  const halfRows = 6;
  const rows = halfRows * 2 + 1;
  const maxLat = Math.min(2.4, Math.max(0.55, dist * 0.22));

  // Sample terrain elevations across the rotated local corridor
  const total = (cols + 1) * rows;
  const worldX = new Float32Array(total);
  const worldZ = new Float32Array(total);
  const elevM = new Float32Array(total);

  let minElev = Infinity;
  let maxElev = -Infinity;
  for (let c = 0; c <= cols; c++) {
    const along = (c / cols) * dist;
    // Taper lateral envelope smoothly to 0 at exact A & B endpoints
    const taper = Math.sin((c / cols) * Math.PI);
    const latSpan = maxLat * Math.pow(taper, 0.72);
    for (let r = 0; r < rows; r++) {
      const idx = c * rows + r;
      const frac = (r - halfRows) / halfRows;
      const lat = frac * latSpan;
      const wx = start.x + ux * along + px * lat;
      const wz = start.y + uz * along + pz * lat;
      worldX[idx] = wx;
      worldZ[idx] = wz;
      const m = terrain.metres(wx, wz);
      elevM[idx] = m;
      if (m < minElev) minElev = m;
      if (m > maxElev) maxElev = m;
    }
  }

  // Flat plains need no detour; keep a clean graceful arc-free path
  if (maxElev - minElev < 260) {
    return [start, end];
  }

  const startIdx = 0 * rows + halfRows;
  const endIdx = cols * rows + halfRows;
  const cost = new Float64Array(total).fill(Infinity);
  const prev = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  cost[startIdx] = 0;

  const baseElev = Math.min(elevM[startIdx], elevM[endIdx]);

  // Forward-advancing + mild lateral transitions (fast DAG-like Dijkstra on ~500 nodes)
  for (let iter = 0; iter < total; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < total; i++) {
      if (!visited[i] && cost[i] < best) {
        best = cost[i];
        u = i;
      }
    }
    if (u < 0 || u === endIdx) break;
    visited[u] = 1;

    const c = Math.floor(u / rows);
    const r = u % rows;
    if (c >= cols) continue;

    for (let dr = -2; dr <= 2; dr++) {
      const nr = r + dr;
      if (nr < 0 || nr >= rows) continue;
      // At final column, snap cleanly into the exact destination cell
      const v = c + 1 === cols ? endIdx : (c + 1) * rows + nr;
      const segDist = Math.hypot(worldX[v] - worldX[u], worldZ[v] - worldZ[u]);
      const dElev = elevM[v] - elevM[u];
      const slope = Math.abs(dElev) / Math.max(0.08, segDist);
      const climbExtra = dElev > 0 ? dElev / 420 : Math.abs(dElev) / 1400;
      const heightAboveBase = Math.max(0, (elevM[u] + elevM[v]) * 0.5 - baseElev);
      // Penalize high peaks & steep ridges so paths choose foothills and lowest passes
      const peakPenalty = Math.pow(heightAboveBase / 1100, 1.55) * 0.95;
      const slopePenalty = Math.pow(slope / 950, 1.4) * 0.42;
      const centerBias = Math.abs(nr - halfRows) / halfRows * 0.06;
      const edgeWeight = segDist * (1 + climbExtra + peakPenalty + slopePenalty + centerBias);

      const nextCost = best + edgeWeight;
      if (nextCost < cost[v]) {
        cost[v] = nextCost;
        prev[v] = u;
      }
    }
  }

  if (!Number.isFinite(cost[endIdx])) return [start, end];

  const rawPath: THREE.Vector2[] = [];
  for (let cur = endIdx; cur >= 0; cur = prev[cur]) {
    rawPath.push(new THREE.Vector2(worldX[cur], worldZ[cur]));
  }
  rawPath.reverse();
  if (rawPath.length < 3) return [start, end];

  // Two passes of gentle Laplacian smoothing (endpoints pinned) for natural ancient-road curves
  let pts = rawPath;
  for (let pass = 0; pass < 2; pass++) {
    const nextPts: THREE.Vector2[] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      nextPts.push(
        new THREE.Vector2(
          pts[i - 1].x * 0.22 + pts[i].x * 0.56 + pts[i + 1].x * 0.22,
          pts[i - 1].y * 0.22 + pts[i].y * 0.56 + pts[i + 1].y * 0.22,
        ),
      );
    }
    nextPts.push(pts[pts.length - 1]);
    pts = nextPts;
  }
  return pts;
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-10) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

function computeWaterMask(
  curve: THREE.Curve<THREE.Vector3>,
  samples: number,
  mode: RouteTravelMode,
  polylines: readonly THREE.Vector2[][],
): Uint8Array {
  const mask = new Uint8Array(samples + 1);
  if (mode !== 'boat') return mask;
  if (polylines.length === 0) {
    mask.fill(1);
    return mask;
  }

  // Precompute AABB per polyline for fast proximity checks
  const threshold = 0.25;
  const thresholdSq = threshold * threshold;
  const boxes = polylines.map((line) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of line) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minZ) minZ = p.y;
      if (p.y > maxZ) maxZ = p.y;
    }
    return {
      minX: minX - threshold,
      maxX: maxX + threshold,
      minZ: minZ - threshold,
      maxZ: maxZ + threshold,
    };
  });

  const raw = new Uint8Array(samples + 1);
  let anyWater = false;
  for (let i = 0; i <= samples; i++) {
    const pt = curve.getPointAt(i / samples);
    let near = false;
    for (let li = 0; li < polylines.length && !near; li++) {
      const box = boxes[li];
      if (pt.x < box.minX || pt.x > box.maxX || pt.z < box.minZ || pt.z > box.maxZ) continue;
      const line = polylines[li];
      for (let j = 0; j < line.length - 1; j++) {
        if (
          pointToSegmentDistSq(pt.x, pt.z, line[j].x, line[j].y, line[j + 1].x, line[j + 1].y) <=
          thresholdSq
        ) {
          near = true;
          break;
        }
      }
    }
    if (near) {
      raw[i] = 1;
      anyWater = true;
    }
  }

  // Off-network waterways (e.g. West Lake / Grand Canal not in china-water.json) keep boat mode
  if (!anyWater) {
    mask.fill(1);
    return mask;
  }

  // Gentle majority filter (radius 2) prevents 1-sample boundary flicker between land & dock
  for (let i = 0; i <= samples; i++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(samples, i + 2); k++) {
      sum += raw[k];
      count++;
    }
    mask[i] = sum * 2 >= count ? 1 : 0;
  }
  return mask;
}

/**
 * Build a complete 3D terrain-hugging route polyline + smooth elevation grade profile.
 * - Waterway routes snap to real `china-water.json` river bends when available.
 * - Overland routes wind around peaks through valleys & mountain passes.
 */
export function buildTerrainAwareRoute(
  from: RouteEndpoint2D,
  to: RouteEndpoint2D,
  mode: RouteTravelMode,
  terrain: RouteTerrainSampler,
  water: WaterGeometryData | null | undefined,
  project: WaterProjector,
  obstacles: readonly LandmarkObstacle[] = [],
  mooringClearance = SKIFF_MOORING_CLEARANCE,
): {
  profilePts: THREE.Vector3[];
  curve: THREE.Curve<THREE.Vector3>;
  elevation: RouteElevationProfile;
  snappedToRiver: boolean;
} {
  const riverPolylines = mode === 'boat' ? extractRiverPolylines(water, project) : [];
  let control2D: THREE.Vector2[] | null = null;
  let snappedToRiver = false;

  if (mode === 'boat') {
    const berth = (endpoint: RouteEndpoint2D): RouteEndpoint2D => {
      const p = new THREE.Vector2(endpoint.wx, endpoint.wz);
      if (!obstacles.some(site => insideLandmark(p, site, mooringClearance))) return endpoint;
      const safe = clearRiverBerth(p, riverPolylines, obstacles, 2.6, mooringClearance);
      return safe ? { wx: safe.x, wz: safe.y } : endpoint;
    };
    const departure = berth(from), arrival = berth(to);
    control2D = buildRiverSnappedPoints(departure, arrival, water, project);
    if (!control2D && (departure !== from || arrival !== to))
      control2D = [new THREE.Vector2(departure.wx, departure.wz), new THREE.Vector2(arrival.wx, arrival.wz)];
    snappedToRiver = control2D !== null;
  }
  if (!control2D) {
    control2D = buildValleyTerrainPoints(from, to, terrain);
  }
  if (mode !== 'boat') control2D = avoidLandmarkFootprints(control2D, obstacles);

  // Build 2D spline matching water-geometry.ts centripetal Catmull-Rom, then sample onto DEM
  const flatSpline = new THREE.CatmullRomCurve3(
    control2D.map((p) => new THREE.Vector3(p.x, 0, p.y)),
    false,
    'centripetal',
  );
  const pathLength = Math.max(0.01, flatSpline.getLength());
  const steps = Math.min(260, Math.max(36, Math.ceil(pathLength / 0.1)));
  let sampled2D = flatSpline.getSpacedPoints(steps);
  if (mode !== 'boat' && obstacles.length) {
    // Recheck sampled bends as well as control points: spline corner cutting must not enter a roof.
    sampled2D = avoidLandmarkFootprints(sampled2D.map(p => new THREE.Vector2(p.x, p.z)), obstacles)
      .map(p => new THREE.Vector3(p.x, 0, p.y));
  } else if (mode === 'boat' && obstacles.length) {
    sampled2D = trimLandmarkMooring(sampled2D, obstacles, mooringClearance);
  }
  if (sampled2D.length === 1) sampled2D.push(sampled2D[0].clone());

  // River routes hug just above the rendered water ribbon (+0.055 vs water +0.035) to prevent
  // 3D parallax drift and sample the local canyon floor so narrow gorges don't spike up cliffs.
  const rawHeights = sampled2D.map((p) => {
    if (!snappedToRiver) return terrain.at(p.x, p.z) + 0.14;
    const c = terrain.at(p.x, p.z);
    const d = 0.055;
    const floor = Math.min(
      c,
      terrain.at(p.x + d, p.z),
      terrain.at(p.x - d, p.z),
      terrain.at(p.x, p.z + d),
      terrain.at(p.x, p.z - d),
    );
    return floor + 0.058;
  });

  if (snappedToRiver && rawHeights.length > 3) {
    // Two gentle passes keep the waterline smooth through steep canyon triangles
    for (let pass = 0; pass < 2; pass++) {
      const prev = rawHeights.slice();
      for (let i = 1; i < rawHeights.length - 1; i++) {
        rawHeights[i] = prev[i - 1] * 0.25 + prev[i] * 0.5 + prev[i + 1] * 0.25;
      }
    }
  }

  const profilePts = sampled2D.map((p, i) => new THREE.Vector3(p.x, rawHeights[i], p.z));
  let curve: THREE.Curve<THREE.Vector3> = new THREE.CatmullRomCurve3(profilePts);
  if (mode !== 'boat' && obstacles.length && curve.getSpacedPoints(800).some(p =>
    obstacles.some(site => insideLandmark(new THREE.Vector2(p.x, p.z), site, 0.035)),
  )) {
    // Exceptional close/overlapping sites use the safe polyline instead of cutting through a model.
    const safe = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < profilePts.length; i++) safe.add(new THREE.LineCurve3(profilePts[i - 1], profilePts[i]));
    curve = safe;
  }
  curve.arcLengthDivisions = Math.min(260, steps);

  // Precompute smoothed elevation grade (metres per world unit) along 120 samples
  const samples = 120;
  const rawMetres = new Float32Array(samples + 1);
  for (let i = 0; i <= samples; i++) {
    const p = curve.getPointAt(i / samples);
    rawMetres[i] = terrain.metres(p.x, p.z);
  }

  const grades = new Float32Array(samples + 1);
  const win = 3; // smooth over ~5% of route length to prevent micro-DEM chatter
  let maxClimbGrade = 0;
  for (let i = 0; i <= samples; i++) {
    const a = Math.max(0, i - win);
    const b = Math.min(samples, i + win);
    const spanDist = Math.max(0.08, ((b - a) / samples) * pathLength);
    const g = (rawMetres[b] - rawMetres[a]) / spanDist;
    grades[i] = g;
    if (g > maxClimbGrade) maxClimbGrade = g;
  }

  const onWater = computeWaterMask(curve, samples, mode, riverPolylines);

  return {
    profilePts,
    curve,
    elevation: {
      grades,
      metres: rawMetres,
      onWater,
      netDeltaM: rawMetres[samples] - rawMetres[0],
      maxClimbGrade,
    },
    snappedToRiver,
  };
}

/** Sample smoothed slope grade (metres per world unit) at normalized progress t ∈ [0, 1]. */
export function sampleGradeAt(elevation: RouteElevationProfile, t: number): number {
  const n = elevation.grades.length - 1;
  const idx = Math.min(n, Math.max(0, Math.round(t * n)));
  return elevation.grades[idx];
}

/** Whether the traveler is physically on a rendered river channel at normalized progress t ∈ [0, 1]. */
export function isOnWaterAt(elevation: RouteElevationProfile, t: number): boolean {
  const n = elevation.onWater.length - 1;
  const idx = Math.min(n, Math.max(0, Math.round(t * n)));
  return elevation.onWater[idx] === 1;
}

/**
 * Ray-march 7 samples along the camera -> traveler line of sight against the true
 * SRTM terrain surface to detect when a foreground mountain peak hides the scholar.
 */
export function isOccludedByForegroundTerrain(
  camPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  terrain: RouteTerrainSampler,
): boolean {
  const sampleFracs = [0.22, 0.36, 0.5, 0.62, 0.74, 0.84, 0.92];
  for (const u of sampleFracs) {
    const rx = camPos.x + (targetPos.x - camPos.x) * u;
    const ry = camPos.y + (targetPos.y - camPos.y) * u;
    const rz = camPos.z + (targetPos.z - camPos.z) * u;
    if (terrain.at(rx, rz) > ry + 0.08) {
      return true;
    }
  }
  return false;
}
