import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { overviewMapView } from '@/lib/poetry/map-camera';

describe('poetry map overview composition', () => {
  const points = [
    new THREE.Vector3(-34, 1, -12),
    new THREE.Vector3(-28, 3, 16),
    new THREE.Vector3(12, 0, 26),
    new THREE.Vector3(35, 0.1, -26),
    new THREE.Vector3(26, 0, 7),
    new THREE.Vector3(-10, 4, 2),
  ];
  for (const aspect of [1.2, 1.5, 1.85]) {
    it(`centers and fits the country at aspect ${aspect} with a gentle 3D tilt`, () => {
      const view = overviewMapView(aspect, points);
      const camera = new THREE.PerspectiveCamera(40, aspect, 0.12, 450);
      camera.position.copy(view.camPos);
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
      const projected = points.map((point) => point.clone().project(camera));
      const xs = projected.map((p) => p.x),
        ys = projected.map((p) => p.y);
      const width = (Math.max(...xs) - Math.min(...xs)) / 2;
      const height = (Math.max(...ys) - Math.min(...ys)) / 2;
      expect(Math.max(width, height)).toBeGreaterThanOrEqual(0.79);
      expect(Math.max(width, height)).toBeLessThanOrEqual(0.85);
      expect(Math.abs(Math.max(...xs) + Math.min(...xs))).toBeLessThan(0.001);
      expect(Math.abs(Math.max(...ys) + Math.min(...ys))).toBeLessThan(0.001);
      const tilt = view.camPos
        .clone()
        .sub(view.target)
        .angleTo(new THREE.Vector3(0, 1, 0));
      expect(THREE.MathUtils.radToDeg(tilt)).toBeCloseTo(25);
    });
  }
});
