import type * as THREE from 'three';
import { loadTerrainLandmark, seatLandmarkOnTerrain } from './landmark-model';
export { landmarkFocusView as changanFocusView } from './landmark-model';

export const CHANGAN_MODEL_URL = '/poetry/landmarks/changan-v3.json';

export function isChanganLocation(
  place:
    | {
        id?: string;
        name?: string;
        ancientName?: string;
        lng?: number | null;
        lat?: number | null;
      }
    | null
    | undefined,
): boolean {
  if (!place || place.lng == null || place.lat == null) return false;
  if (Math.abs(place.lng - 108.9402) > 0.3 || Math.abs(place.lat - 34.3416) > 0.3) return false;
  return (
    place.id === 'changan-xian' || /长安|西安|京兆/.test(place.ancientName ?? place.name ?? '')
  );
}

export function loadChanganLandmark(): Promise<THREE.Group> {
  return loadTerrainLandmark(CHANGAN_MODEL_URL, 'changan-city-relief');
}

/** Architectural size stays fixed on the map; the camera reveals details as it approaches. */
export const CHANGAN_MAP_SCALE = 0.23;
export const CHANGAN_MODEL_MAX_DISTANCE = 29;

export function seatChanganOnTerrain(
  model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number,
) {
  seatLandmarkOnTerrain(model, x, z, heightAt, CHANGAN_MAP_SCALE);
}
