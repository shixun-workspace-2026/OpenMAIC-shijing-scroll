import type * as THREE from 'three';
import { loadTerrainLandmark, seatLandmarkOnTerrain } from './landmark-model';

export const HUANGHELOU_MODEL_URL = '/poetry/landmarks/huanghelou-v1.json';

export function isHuanghelouLocation(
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
  if (Math.abs(place.lng - 114.3025) > 0.24 || Math.abs(place.lat - 30.5446) > 0.24) return false;
  return place.id === 'yellow-crane-tower' || /黄鹤楼|黄鹤/.test(place.ancientName ?? place.name ?? '');
}

export function loadHuanghelouLandmark(): Promise<THREE.Group> {
  return loadTerrainLandmark(HUANGHELOU_MODEL_URL, 'huanghelou-tower');
}

export const HUANGHELOU_MAP_SCALE = 0.36;
export const HUANGHELOU_MODEL_MAX_DISTANCE = 31;

export function seatHuanghelouOnTerrain(
  model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number,
) {
  seatLandmarkOnTerrain(model, x, z, heightAt, HUANGHELOU_MAP_SCALE);
}
