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
  type LandmarkArchetypeId,
} from './landmark-archetypes';
import { landmarkFocusView, type LandmarkFraming } from './landmark-model';
import type { LandmarkAccessSpec } from './landmark-access';

// GLBs are normalized with the entrance facing local +Z. Bridge openings also
// face +Z, while their deck runs along X. These angles are relative to that
// facade, never to the map's north: changing a placement's yaw must move its
// inspection camera with it.
const LANDMARK_INSPECTION_VIEWS: Record<LandmarkArchetypeId, {
  frontBearing: number; offsetDeg: number; elevationDeg: number;
}> = {
  'city-gate': { frontBearing: 0, offsetDeg: -10, elevationDeg: 26 },
  'frontier-pass': { frontBearing: 0, offsetDeg: -10, elevationDeg: 28 },
  'pavilion-tower': { frontBearing: 0, offsetDeg: -12, elevationDeg: 28 },
  'temple-bell': { frontBearing: 0, offsetDeg: 0, elevationDeg: 26 },
  'ferry-pier': { frontBearing: 0, offsetDeg: -12, elevationDeg: 26 },
  'stone-bridge': { frontBearing: 0, offsetDeg: -18, elevationDeg: 24 },
  'mountain-peak': { frontBearing: 0, offsetDeg: 33, elevationDeg: 34 },
  'lake-pond': { frontBearing: 0, offsetDeg: -8, elevationDeg: 50 },
};

function inspectionView(archetype: LandmarkArchetypeId, yaw: number) {
  const view = LANDMARK_INSPECTION_VIEWS[archetype];
  return {
    bearing: yaw + view.frontBearing + view.offsetDeg * Math.PI / 180,
    elevationDeg: view.elevationDeg,
  };
}

export interface MapLandmarkDescriptor {
  readonly id: string;
  readonly archetype?: LandmarkArchetypeId;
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
    ...inspectionView('temple-bell', -0.18),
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
    resolved.archetype === 'lake-pond' ? -.12 :
    resolved.archetype === 'pavilion-tower' || resolved.archetype === 'mountain-peak' ? -0.18 : -0.22);
  // Normalized bounds of the shipped GLBs, including steps and roof overhangs.
  const bounds = {
    'city-gate': [0.90, 0.93], 'frontier-pass': [0.93, 0.52],
    'temple-bell': [0.93, 0.64], 'pavilion-tower': [0.81, 0.93], 'ferry-pier': [0.87, 0.93],
    'stone-bridge': [0.93, 0.64],
    'mountain-peak': [.88, .925], 'lake-pond': [.925, .885],
  }[resolved.archetype];
  return { ...resolved, ...inspectionView(resolved.archetype, yaw), access: { halfWidth: bounds[0] * scale, halfDepth: bounds[1] * scale, yaw,
    entrance: resolved.archetype === 'stone-bridge' ? 'left' : 'front' } };
}

export function mapLandmarkFocusView(
  place: ArchetypePlaceCandidate | null | undefined,
  anchor: THREE.Vector3,
  shiftedTarget: THREE.Vector3,
  heightAt: (x: number, z: number) => number,
  framing?: LandmarkFraming,
) {
  const landmark = mapLandmarkForPlace(place);
  return landmarkFocusView(anchor, shiftedTarget, heightAt, landmark?.focusDistance, landmark?.bearing, landmark?.elevationDeg, framing);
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
