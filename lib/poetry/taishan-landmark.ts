import type * as THREE from 'three';
import { loadTerrainLandmark, seatLandmarkOnTerrain } from './landmark-model';

export const TAISHAN_MODEL_URL = '/poetry/landmarks/taishan-v1.json?v=1';
export const TAISHAN_MAP_SCALE = 0.20;
export const TAISHAN_MODEL_MAX_DISTANCE = 31;

export function isTaishanLocation(place: {
  id?: string; name?: string; ancientName?: string; lng?: number | null; lat?: number | null;
} | null | undefined): boolean {
  if (!place || place.lng == null || place.lat == null) return false;
  if (Math.abs(place.lng - 117.1066) > 0.12 || Math.abs(place.lat - 36.2562) > 0.12) return false;
  return place.id === 'taishan' || place.id === 'mt-taishan' || /^(泰山|东岳|岱宗|岱岳)$/.test(place.ancientName ?? place.name ?? '');
}

export function loadTaishanLandmark(): Promise<THREE.Group> {
  return loadTerrainLandmark(TAISHAN_MODEL_URL, 'taishan-peak-gate');
}

export function seatTaishanOnTerrain(
  model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number,
) {
  seatLandmarkOnTerrain(model, x, z, heightAt, TAISHAN_MAP_SCALE);
}
