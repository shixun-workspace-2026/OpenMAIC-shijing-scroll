import type * as THREE from 'three';
import { CHANGAN_MODEL_MAX_DISTANCE, isChanganLocation, loadChanganLandmark, seatChanganOnTerrain } from './changan-landmark';
import { HANSHAN_MODEL_MAX_DISTANCE, isHanshanLocation, loadHanshanLandmark, seatHanshanOnTerrain } from './hanshan-landmark';
import { TAISHAN_MODEL_MAX_DISTANCE, isTaishanLocation, loadTaishanLandmark, seatTaishanOnTerrain } from './taishan-landmark';

import { landmarkFocusView } from './landmark-model';

const landmarks = [
  { id: 'changan-xian', matches: isChanganLocation, maxDistance: CHANGAN_MODEL_MAX_DISTANCE,
    focusDistance: 10.5, bearing: undefined, load: loadChanganLandmark, seat: seatChanganOnTerrain },
  { id: 'hanshan-temple', matches: isHanshanLocation, maxDistance: HANSHAN_MODEL_MAX_DISTANCE,
    focusDistance: 7.5, bearing: -0.48, load: loadHanshanLandmark, seat: seatHanshanOnTerrain },
  { id: 'taishan', matches: isTaishanLocation, maxDistance: TAISHAN_MODEL_MAX_DISTANCE,
    focusDistance: 8.5, bearing: -0.62, load: loadTaishanLandmark, seat: seatTaishanOnTerrain },
] as const;

export function mapLandmarkForPlace(place: Parameters<typeof isChanganLocation>[0]) {
  return landmarks.find(landmark => landmark.matches(place));
}

export function mapLandmarkFocusView(
  place: Parameters<typeof isChanganLocation>[0], anchor: THREE.Vector3,
  shiftedTarget: THREE.Vector3, heightAt: (x: number, z: number) => number,
) {
  const landmark = mapLandmarkForPlace(place);
  return landmarkFocusView(anchor, shiftedTarget, heightAt, landmark?.focusDistance, landmark?.bearing);
}

/** IDs keep neighboring sites and other model fallbacks independent of the active model. */
export function visibleLandmarkForPlace(model: THREE.Group | null, place: Parameters<typeof isChanganLocation>[0]) {
  return Boolean(model?.visible && mapLandmarkForPlace(place)?.id === model.userData.landmarkId);
}
