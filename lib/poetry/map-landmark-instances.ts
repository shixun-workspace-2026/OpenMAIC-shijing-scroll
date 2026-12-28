import * as THREE from 'three';
import { mapLandmarkForPlace, type MapLandmarkDescriptor } from './map-landmarks';
import { LANDMARK_ARCHETYPES, type ArchetypePlaceCandidate } from './landmark-archetypes';
import { insideLandmark, type LandmarkObstacle } from './landmark-access';
import { SKIFF_MOORING_CLEARANCE } from './skiff-placement';

export interface MapLandmarkTarget {
  readonly key: string;
  readonly placementKey?: string;
  readonly landmark: MapLandmarkDescriptor;
  readonly lng: number;
  readonly lat: number;
}

/** Calculate the same slope seating before async GLB loading so routes never reserve
 * an old geographic centre after a building steps onto a nearby level bank.
 */
export function seatedLandmarkObstacle(
  target: MapLandmarkTarget, x: number, z: number,
  heightAt: (x: number, z: number) => number,
): LandmarkObstacle | null {
  const { landmark } = target;
  if (!landmark.access) return null;
  const model = new THREE.Group();
  const archetype = landmark.archetype ?? (landmark.id === 'hanshan-temple' ? 'temple-bell' : undefined);
  if (archetype) {
    const spec = LANDMARK_ARCHETYPES[archetype];
    model.userData.archetypeId = archetype;
    model.userData.footprint = { width: spec.footprintWidth, depth: spec.footprintDepth };
  }
  landmark.seat(model, x, z, heightAt);
  return { ...landmark.access, x: model.position.x, z: model.position.z, id: landmark.id };
}

/** Move only the miniature's presentation anchor onto a free bank. Historical
 * pins and river centreline geometry remain unchanged.
 */
export function planRiverLandmark(
  target: MapLandmarkTarget, x: number, z: number,
  heightAt: (x: number, z: number) => number, riverPoints: readonly THREE.Vector2[],
) {
  const original = seatedLandmarkObstacle(target, x, z, heightAt);
  const initial = { anchorX: x, anchorZ: z, obstacle: original };
  if (!original || !riverPoints.length) return initial;
  const margin = SKIFF_MOORING_CLEARANCE + .1;
  const nearby = riverPoints.filter(p => Math.hypot(p.x - x, p.y - z) < 4.5);
  const clear = (site: LandmarkObstacle) => !nearby.some(p => insideLandmark(p, site, margin));
  if (clear(original)) return initial;
  // Check all headings at each distance before moving farther from the geographic pin.
  for (let radius = .18; radius <= 3.3; radius += .18) {
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      const anchorX = x + Math.cos(angle) * radius, anchorZ = z + Math.sin(angle) * radius;
      const obstacle = seatedLandmarkObstacle(target, anchorX, anchorZ, heightAt)!;
      if (clear(obstacle)) return { anchorX, anchorZ, obstacle };
    }
  }
  return initial;
}

/** The caller passes the current verse/leg's sites, not the entire lifetime/nationwide collection. */
export function resolveMapLandmarkTargets(places: readonly ArchetypePlaceCandidate[]): MapLandmarkTarget[] {
  const targets = new Map<string, MapLandmarkTarget>();
  for (const place of places) {
    if (place.lng == null || place.lat == null) continue;
    const landmark = mapLandmarkForPlace(place);
    if (!landmark) continue;
    const key = `${landmark.id}:${place.lng}:${place.lat}`;
    targets.set(key, { key, landmark, lng: place.lng, lat: place.lat });
  }
  return [...targets.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Reconcile by identity: adding an endpoint or typing in the search field never remounts its peers. */
export class MapLandmarkInstances {
  readonly models = new Map<string, THREE.Group>();
  private pending = new Set<string>();
  private desired = new Set<string>();
  private disposed = false;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly seat: (model: THREE.Group, target: MapLandmarkTarget) => void,
    private readonly release: (model: THREE.Group) => void,
  ) {}
  reconcile(targets: readonly MapLandmarkTarget[]) {
    this.desired = new Set(targets.map(t => t.key));
    for (const [key, model] of this.models) {
      if (this.desired.has(key) && model.userData.placementKey === targets.find(t => t.key === key)?.placementKey) continue;
      this.scene.remove(model); this.models.delete(key); this.release(model);
    }
    for (const target of targets) {
      if (this.models.has(target.key) || this.pending.has(target.key)) continue;
      this.pending.add(target.key);
      void target.landmark.load().then(model => {
        if (this.disposed || !this.desired.has(target.key)) { this.release(model); return; }
        this.seat(model, target);
        model.userData.landmarkId = target.landmark.id;
        model.userData.placementKey = target.placementKey;
        model.userData.maxDistance = target.landmark.maxDistance;
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        for (const child of model.children) if (!child.userData.ignoreLabelBounds && !child.userData.terrainShadow)
          bounds.expandByObject(child);
        if (!bounds.isEmpty()) model.userData.architecturalBounds = bounds;
        // Cache the actual silhouette once. A rotated box's empty corners otherwise keep
        // thin roofs, bridge arches and detached steps too small during close-up framing.
        const points: THREE.Vector3[] = [];
        model.traverse(child => {
          if (!(child instanceof THREE.Mesh)) return;
          for (let part: THREE.Object3D | null = child; part && part !== model; part = part.parent) {
            if (part.userData.ignoreLabelBounds || part.userData.terrainShadow) return;
          }
          const positions = child.geometry.getAttribute('position');
          if (!positions) return;
          for (let i = 0; i < positions.count; i++)
            points.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld));
        });
        if (points.length) model.userData.architecturalFramePoints = points;
        model.visible = false;
        this.models.set(target.key, model); this.scene.add(model);
      }).catch(() => { /* Geographic markers remain available when an optional asset fails. */ })
        .finally(() => this.pending.delete(target.key));
    }
  }
  dispose() {
    this.disposed = true; this.desired.clear();
    for (const model of this.models.values()) { this.scene.remove(model); this.release(model); }
    this.models.clear();
  }
}
