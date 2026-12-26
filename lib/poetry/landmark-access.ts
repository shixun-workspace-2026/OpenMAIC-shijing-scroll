import * as THREE from 'three';
import { SKIFF_MOORING_CLEARANCE, SKIFF_HULL_RADIUS, SKIFF_MAX_SCALE, SKIFF_HALF_WIDTH, SKIFF_HALF_LENGTH } from './skiff-placement';

/** Presentation-space footprint of a map symbol, not a change to its geographic coordinate. */
export interface LandmarkAccessSpec {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly yaw: number;
  readonly entrance?: 'front' | 'left';
}
export interface LandmarkObstacle extends LandmarkAccessSpec {
  readonly x: number;
  readonly z: number;
  readonly id: string;
}

function local(point: THREE.Vector2, site: LandmarkObstacle) {
  const x = point.x - site.x, z = point.y - site.z;
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return new THREE.Vector2(x * c - z * s, x * s + z * c);
}
function world(x: number, z: number, site: LandmarkObstacle) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return new THREE.Vector2(site.x + x * c + z * s, site.z - x * s + z * c);
}
export function insideLandmark(point: THREE.Vector2, site: LandmarkObstacle, margin = 0) {
  const p = local(point, site);
  return Math.abs(p.x) < site.halfWidth + margin - 1e-7 &&
    Math.abs(p.y) < site.halfDepth + margin - 1e-7;
}

/** A stationary scholar stands on the apron in front of the entrance, never at the roof centre. */
export function landmarkStandingPoint(site: LandmarkObstacle, clearance = 0.24) {
  if (site.entrance === 'left') return world(-site.halfWidth - clearance, 0, site);
  return world(0, site.halfDepth + clearance, site);
}

function crosses(a: THREE.Vector2, b: THREE.Vector2, site: LandmarkObstacle, margin: number) {
  const p = local(a, site), q = local(b, site);
  let enter = 0, exit = 1;
  for (const [start, delta, radius] of [
    [p.x, q.x - p.x, site.halfWidth + margin - 1e-6],
    [p.y, q.y - p.y, site.halfDepth + margin - 1e-6],
  ]) {
    if (Math.abs(delta) < 1e-10) {
      if (Math.abs(start) >= radius) return false;
    } else {
      const t0 = (-radius - start) / delta, t1 = (radius - start) / delta;
      enter = Math.max(enter, Math.min(t0, t1));
      exit = Math.min(exit, Math.max(t0, t1));
      if (enter >= exit) return false;
    }
  }
  return exit > 0 && enter < 1;
}

/** Shortest visible connection around rotated building footprints. Keeps the existing valley route. */
function detour(a: THREE.Vector2, b: THREE.Vector2, sites: readonly LandmarkObstacle[], margin: number) {
  const clear = (p: THREE.Vector2, q: THREE.Vector2) => !sites.some(s => crosses(p, q, s, margin));
  if (clear(a, b)) return [a, b];
  const nodes = [a, b, ...sites.flatMap(s => [-1, 1].flatMap(x => [-1, 1].map(z =>
    world(x * (s.halfWidth + margin + 0.01), z * (s.halfDepth + margin + 0.01), s),
  )))].filter((p, i) => i < 2 || !sites.some(s => insideLandmark(p, s, margin)));
  const distance = nodes.map(() => Infinity), parent = nodes.map(() => -1), used = new Set<number>();
  distance[0] = 0;
  for (let step = 0; step < nodes.length; step++) {
    let best = -1;
    for (let i = 0; i < nodes.length; i++) if (!used.has(i) && (best < 0 || distance[i] < distance[best])) best = i;
    if (best < 0 || !Number.isFinite(distance[best])) break;
    if (best === 1) {
      const result = [b];
      for (let p = parent[1]; p >= 0; p = parent[p]) result.unshift(nodes[p]);
      return result;
    }
    used.add(best);
    for (let i = 0; i < nodes.length; i++) {
      const d = distance[best] + nodes[best].distanceTo(nodes[i]);
      if (!used.has(i) && d < distance[i] && clear(nodes[best], nodes[i])) {
        distance[i] = d; parent[i] = best;
      }
    }
  }
  // Overlapping symbols: do not draw a route through their combined footprint.
  return [];
}

export function avoidLandmarkFootprints(
  points: readonly THREE.Vector2[], sites: readonly LandmarkObstacle[], margin = 0.12,
) {
  if (!sites.length || points.length < 2) return points.map(p => p.clone());
  const safeEndpoint = (p: THREE.Vector2) => {
    const site = sites.find(s => insideLandmark(p, s, margin));
    if (!site) return p.clone();
    let clearance = margin + 0.24;
    let safe = landmarkStandingPoint(site, clearance);
    // Adjacent symbols can overlap at national-map scale. Find an apron outside their union.
    while (sites.some(s => insideLandmark(safe, s, margin))) {
      clearance += 0.16;
      safe = landmarkStandingPoint(site, clearance);
    }
    return safe;
  };
  const waypoints = [safeEndpoint(points[0]), ...points.slice(1, -1).filter(p =>
    !sites.some(s => insideLandmark(p, s, margin)),
  ), safeEndpoint(points[points.length - 1])];
  const result = [waypoints[0]];
  for (const p of waypoints.slice(1)) {
    const leg = detour(result[result.length - 1], p, sites, margin);
    if (leg.length) result.push(...leg.slice(1));
  }
  return result;
}

/** Moor along the existing water course, outside symbols; never relocate a boat to a land gate. */
export function skiffOverlapsLandmark(
  point: THREE.Vector2, yaw: number, site: LandmarkObstacle, clearance = SKIFF_MOORING_CLEARANCE,
) {
  const scale = Math.min(SKIFF_MAX_SCALE, Math.max(0, (clearance - .12) / SKIFF_HULL_RADIUS));
  const boatX = new THREE.Vector2(Math.cos(yaw), -Math.sin(yaw));
  const boatZ = new THREE.Vector2(Math.sin(yaw), Math.cos(yaw));
  const siteX = new THREE.Vector2(Math.cos(site.yaw), -Math.sin(site.yaw));
  const siteZ = new THREE.Vector2(Math.sin(site.yaw), Math.cos(site.yaw));
  const offset = point.clone().sub(new THREE.Vector2(site.x, site.z));
  // Four separating axes retain the hull's narrow beam. A small allowance covers buoyancy/steering.
  return [boatX, boatZ, siteX, siteZ].every(axis => {
    const hull = SKIFF_HALF_WIDTH * scale * Math.abs(axis.dot(boatX)) +
      SKIFF_HALF_LENGTH * scale * Math.abs(axis.dot(boatZ));
    const building = site.halfWidth * Math.abs(axis.dot(siteX)) + site.halfDepth * Math.abs(axis.dot(siteZ));
    return Math.abs(offset.dot(axis)) < hull + building + .12;
  });
}

function mooringBlocked(point: THREE.Vector2, yaw: number, sites: readonly LandmarkObstacle[], clearance: number) {
  // Arrival steering can still be settling by a few degrees. Reserve that range rather than 360 degrees.
  return sites.some(site => [-Math.PI / 12, 0, Math.PI / 12].some(turn =>
    skiffOverlapsLandmark(point, yaw + turn, site, clearance),
  ));
}

export function trimLandmarkMooring(
  points: readonly THREE.Vector3[],
  sites: readonly LandmarkObstacle[],
  clearance = SKIFF_MOORING_CLEARANCE,
) {
  const blocked = (index: number) => {
    const p = points[index], a = points[Math.max(0, index - 1)], b = points[Math.min(points.length - 1, index + 1)];
    return mooringBlocked(new THREE.Vector2(p.x, p.z), Math.atan2(b.x - a.x, b.z - a.z), sites, clearance);
  };
  let start = 0, end = points.length - 1;
  while (start < end && blocked(start)) start++;
  while (end > start && blocked(end)) end--;
  return points.slice(start, end + 1).map(p => p.clone());
}

/** Find a nearby berth on a mapped river, with room for the full hull at any supported zoom. */
export function clearRiverBerth(
  anchor: THREE.Vector2, rivers: readonly (readonly THREE.Vector2[])[],
  sites: readonly LandmarkObstacle[], maxDistance = 2.6,
  clearance = SKIFF_MOORING_CLEARANCE,
): THREE.Vector2 | null {
  let best: THREE.Vector2 | null = null, distance = maxDistance * maxDistance;
  const consider = (p: THREE.Vector2, yaw: number) => {
    const d = p.distanceToSquared(anchor);
    if (d > distance || mooringBlocked(p, yaw, sites, clearance)) return;
    distance = d; best = p;
  };
  for (const line of rivers) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], delta = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(anchor.clone().sub(a).dot(delta) / Math.max(delta.lengthSq(), 1e-8), 0, 1);
    const closest = a.clone().lerp(b, t);
    if (closest.distanceToSquared(anchor) > maxDistance * maxDistance) continue;
    const yaw = Math.atan2(delta.x, delta.y);
    consider(closest, yaw);
    // Segment interiors, not just coarse GeoJSON vertices, can supply a safe nearby berth.
    const steps = Math.max(1, Math.ceil(a.distanceTo(b) / .06));
    for (let j = 0; j <= steps; j++) consider(a.clone().lerp(b, j / steps), yaw);
  }
  return best;
}

/** Sprite overlays still need building depth: use cached architectural bounds, excluding smoke/shadows. */
export function occludedByLandmark(camera: THREE.Vector3, person: THREE.Vector3, models: Iterable<THREE.Group>) {
  const head = person.clone().add(new THREE.Vector3(0, 0.18, 0));
  const distance = camera.distanceTo(head);
  const ray = new THREE.Ray(camera, head.clone().sub(camera).normalize());
  const hit = new THREE.Vector3();
  for (const model of models) {
    const bounds = model.userData.architecturalBounds as THREE.Box3 | undefined;
    if (model.visible && bounds && ray.intersectBox(bounds, hit) && camera.distanceTo(hit) < distance - 0.05)
      return true;
  }
  return false;
}
