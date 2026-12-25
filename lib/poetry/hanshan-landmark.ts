import type * as THREE from 'three';
import { loadTerrainLandmark, seatLandmarkOnTerrain } from './landmark-model';

export const HANSHAN_MODEL_URL = '/poetry/landmarks/hanshan-v1.json?v=2';
export const HANSHAN_MAP_SCALE = 0.28;
export const HANSHAN_MODEL_MAX_DISTANCE = 29;

export function isHanshanLocation(place: {
  id?: string; name?: string; ancientName?: string; lng?: number | null; lat?: number | null;
} | null | undefined): boolean {
  if (!place || place.lng == null || place.lat == null) return false;
  if (Math.abs(place.lng - 120.5683) > 0.025 || Math.abs(place.lat - 31.3112) > 0.025) return false;
  return place.id === 'hanshan-temple' || /^(寒山寺|枫桥寺)$/.test(place.ancientName ?? place.name ?? '');
}

export function loadHanshanLandmark(): Promise<THREE.Group> {
  return loadTerrainLandmark(HANSHAN_MODEL_URL, 'hanshan-bell-pavilion');
}

export function seatHanshanOnTerrain(
  model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number,
) {
  seatLandmarkOnTerrain(model, x, z, heightAt, HANSHAN_MAP_SCALE);
}
