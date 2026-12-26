import { expect, it } from 'vitest';
import * as THREE from 'three';
import { mapLandmarkFocusView } from '@/lib/poetry/map-landmarks';
import { landmarkFocusView } from '@/lib/poetry/landmark-model';

it('shows the Hanshan facade with a lower angle aligned to the temple entrance', () => {
  const anchor = new THREE.Vector3(0, 0, 0);
  const { camPos, target } = mapLandmarkFocusView(
    { id: 'hanshan-temple', lng: 120.5683, lat: 31.3112 }, anchor, anchor, () => 0,
  );
  const offset = camPos.clone().sub(target);
  expect(Math.atan2(offset.x, offset.z)).toBeCloseTo(-.18);
  expect(THREE.MathUtils.radToDeg(Math.asin(offset.y / offset.length()))).toBeCloseTo(26);
});

it('raises a preferred low view if foreground terrain blocks the temple', () => {
  const anchor = new THREE.Vector3();
  const terrain = (_x: number, z: number) => z > 2 && z < 4 ? 4 : 0;
  const view = landmarkFocusView(anchor, anchor, terrain, 7.5, -.18, 26);
  const direction = view.camPos.clone().sub(view.target);
  expect(THREE.MathUtils.radToDeg(Math.asin(direction.y / direction.length()))).toBeGreaterThan(26);
});

it('retains the standard view for landmarks without a custom elevation', () => {
  const anchor = new THREE.Vector3();
  const view = landmarkFocusView(anchor, anchor, () => 0, 8, 0);
  const offset = view.camPos.clone().sub(view.target);
  expect(THREE.MathUtils.radToDeg(Math.asin(offset.y / offset.length()))).toBeCloseTo(38);
});
