import type * as THREE from 'three';
import { CHINA_ADMIN_COORDS, POETRY_GEO_LANDMARKS } from './geo-gazetteer';
import {
  HANSHAN_MODEL_MAX_DISTANCE,
  isHanshanLocation,
  loadHanshanLandmark,
  seatHanshanOnTerrain,
} from './hanshan-landmark';
import {
  resolveArchetypeLandmarkForPlace,
  LANDMARK_ARCHETYPES,
  LANDMARK_PLACEMENTS,
  type ArchetypePlaceCandidate,
} from './landmark-archetypes';
import { landmarkFocusView } from './landmark-model';
import type { LandmarkAccessSpec } from './landmark-access';

export interface MapLandmarkDescriptor {
  readonly id: string;
  readonly maxDistance: number;
  readonly focusDistance: number;
  readonly bearing?: number;
  readonly elevationDeg?: number;
  readonly access?: LandmarkAccessSpec;
  load(): Promise<THREE.Group>;
  seat(model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number): void;
}

const dedicatedLandmarks = [
  {
    id: 'hanshan-temple',
    matches: isHanshanLocation,
    maxDistance: HANSHAN_MODEL_MAX_DISTANCE,
    focusDistance: 7.5,
    bearing: -0.18,
    elevationDeg: 26,
    access: { halfWidth: 0.93 * 0.65, halfDepth: 0.64 * 0.65, yaw: -0.18 },
    load: loadHanshanLandmark,
    seat: seatHanshanOnTerrain,
  },
] as const;

export function mapLandmarkForPlace(
  place: ArchetypePlaceCandidate | null | undefined,
): MapLandmarkDescriptor | undefined {
  if (place && !place.category) {
    const placeId = place.id;
    const name = (place.ancientName ?? place.name ?? '').replace(/^\d+\.\s*/, '').trim();
    const known = POETRY_GEO_LANDMARKS.find(p => p.name === name || p.ancientNames.includes(name)) ??
      POETRY_GEO_LANDMARKS.find(p => p.id === placeId);
    const category = known?.category ?? (CHINA_ADMIN_COORDS[name] ? 'city' : undefined);
    if (category) place = { ...place, category };
  }
  const dedicated = dedicatedLandmarks.find((landmark) => landmark.matches(place));
  if (dedicated) return dedicated;
  const resolved = resolveArchetypeLandmarkForPlace(place);
  if (!resolved) return undefined;
  const spec = LANDMARK_ARCHETYPES[resolved.archetype];
  const placement = LANDMARK_PLACEMENTS.find(p => p.id === resolved.id);
  const scale = placement?.scale ?? spec.defaultScale;
  const yaw = placement ? placement.yaw ?? 0 : (resolved.archetype === 'stone-bridge' ? 0.12 : resolved.archetype === 'city-gate' ? -0.2 :
    resolved.archetype === 'pavilion-tower' ? -0.18 : -0.22);
  // Normalized bounds of the shipped GLBs, including steps and roof overhangs.
  const bounds = {
    'city-gate': [0.90, 0.93], 'frontier-pass': [0.93, 0.52],
    'temple-bell': [0.93, 0.64], 'pavilion-tower': [0.81, 0.93], 'ferry-pier': [0.87, 0.93],
    'stone-bridge': [0.93, 0.64],
  }[resolved.archetype];
  return { ...resolved, access: { halfWidth: bounds[0] * scale, halfDepth: bounds[1] * scale, yaw,
    entrance: resolved.archetype === 'stone-bridge' ? 'left' : 'front' } };
}

export function mapLandmarkFocusView(
  place: ArchetypePlaceCandidate | null | undefined,
  anchor: THREE.Vector3,
  shiftedTarget: THREE.Vector3,
  heightAt: (x: number, z: number) => number,
) {
  const landmark = mapLandmarkForPlace(place);
  return landmarkFocusView(anchor, shiftedTarget, heightAt, landmark?.focusDistance, landmark?.bearing, landmark?.elevationDeg);
}

/** IDs keep neighboring sites and other model fallbacks independent of the active model. */
export function visibleLandmarkForPlace(
  model: THREE.Group | null,
  place: ArchetypePlaceCandidate | null | undefined,
) {
  return Boolean(model?.visible && mapLandmarkForPlace(place)?.id === model.userData.landmarkId);
}

export function visibleLandmarkModelForPlace(
  models: Iterable<THREE.Group>, place: ArchetypePlaceCandidate | null | undefined,
) {
  const id = mapLandmarkForPlace(place)?.id;
  if (!id) return undefined;
  return [...models].find(model => model.visible && model.userData.landmarkId === id);
}
