import type * as THREE from 'three';
import { LANDMARK_ARCHETYPES, loadGlbLandmarkArchetype, seatGlbLandmarkOnTerrain } from './landmark-archetypes';

export const HANSHAN_MODEL_URL = LANDMARK_ARCHETYPES['temple-bell'].glbUrl;
export const HANSHAN_MAP_SCALE = LANDMARK_ARCHETYPES['temple-bell'].defaultScale;
export const HANSHAN_MODEL_MAX_DISTANCE = 29;

export function isHanshanLocation(place: {
  id?: string; name?: string; ancientName?: string; lng?: number | null; lat?: number | null;
} | null | undefined): boolean {
  if (!place || place.lng == null || place.lat == null) return false;
  if (Math.abs(place.lng - 120.5683) > 0.025 || Math.abs(place.lat - 31.3112) > 0.025) return false;
  return place.id === 'hanshan-temple' || /^(寒山寺|枫桥寺)$/.test(place.ancientName ?? place.name ?? '');
}

export function loadHanshanLandmark(): Promise<THREE.Group> {
  return loadGlbLandmarkArchetype('temple-bell', { name: 'hanshan-temple-hall' });
}

export function seatHanshanOnTerrain(
  model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number,
) {
  seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: HANSHAN_MAP_SCALE, yaw: -0.18 });
}
