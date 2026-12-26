import * as THREE from 'three';
import { mapLandmarkForPlace, type MapLandmarkDescriptor } from './map-landmarks';
import type { ArchetypePlaceCandidate } from './landmark-archetypes';

export interface MapLandmarkTarget {
  readonly key: string;
  readonly landmark: MapLandmarkDescriptor;
  readonly lng: number;
  readonly lat: number;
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
      if (this.desired.has(key)) continue;
      this.scene.remove(model); this.models.delete(key); this.release(model);
    }
    for (const target of targets) {
      if (this.models.has(target.key) || this.pending.has(target.key)) continue;
      this.pending.add(target.key);
      void target.landmark.load().then(model => {
        if (this.disposed || !this.desired.has(target.key)) { this.release(model); return; }
        this.seat(model, target);
        model.userData.landmarkId = target.landmark.id;
        model.userData.maxDistance = target.landmark.maxDistance;
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        for (const child of model.children) if (!child.userData.ignoreLabelBounds && !child.userData.terrainShadow)
          bounds.expandByObject(child);
        if (!bounds.isEmpty()) model.userData.architecturalBounds = bounds;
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
