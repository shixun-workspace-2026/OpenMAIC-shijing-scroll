import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyCameraViewportOffset, overviewMapView, routeFacingMapView } from '@/lib/poetry/map-camera';
import { travelerDirection } from '@/lib/poetry/traveler-motion';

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

  it('pins the focused place inside the unobstructed viewport across full 360-degree orbiting via setViewOffset', () => {
    const viewportW = 1440;
    const viewportH = 900;
    const rightOccluded = 0.28;
    const place = new THREE.Vector3(12.5, 0.4, -7.2);
    const radius = 15;
    const camera = new THREE.PerspectiveCamera(40, viewportW / viewportH, 0.12, 2000);
    applyCameraViewportOffset(camera, viewportW, viewportH, rightOccluded);

    const expectedScreenX = viewportW * (1 - rightOccluded) * 0.5;
    for (const azimuth of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      camera.position.set(
        place.x + Math.sin(azimuth) * radius * 0.8,
        place.y + radius * 0.6,
        place.z + Math.cos(azimuth) * radius * 0.8,
      );
      camera.lookAt(place);
      camera.updateMatrixWorld();
      const projected = place.clone().project(camera);
      const screenX = (projected.x * 0.5 + 0.5) * viewportW;
      expect(screenX).toBeCloseTo(expectedScreenX, 1);
    }

    const view = overviewMapView(viewportW / viewportH, points, {
      rightOccludedRatio: rightOccluded,
      fillX: 0.92,
      fillY: 0.88,
      useViewOffset: true,
    });
    camera.position.copy(view.camPos);
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    for (const point of points) {
      const p = point.clone().project(camera);
      expect(p.x).toBeGreaterThan(-1);
      expect(p.x).toBeLessThan(1 - 2 * rightOccluded);
    }
  });
});

describe('shared walking route presentation', () => {
  it.each([0, 45, 90, 135, 180, 225, 270, 315])('shows a side-front view for a %s-degree route and fits both endpoints beside the drawer', degrees => {
    const angle = THREE.MathUtils.degToRad(degrees);
    const heading = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const from = heading.clone().multiplyScalar(-5), to = heading.clone().multiplyScalar(5);
    const curve = new THREE.LineCurve3(from, to);
    const points = [from, to].flatMap(p => [p.clone().add(new THREE.Vector3(-1, 0, -1)), p.clone().add(new THREE.Vector3(1, 1.8, 1))]);
    const opts = { tiltDeg: 47, rightOccludedRatio: .35, useViewOffset: true, fillX: .92, fillY: .88 };
    const view = routeFacingMapView(1.5, points, curve, opts);
    const camera = new THREE.PerspectiveCamera(40, 1.5, .1, 1000);
    applyCameraViewportOffset(camera, 1200, 800, .35);
    camera.position.copy(view.camPos); camera.lookAt(view.target); camera.updateMatrixWorld();
    for (const point of points) {
      const p = point.clone().project(camera);
      expect(p.x).toBeGreaterThan(-1); expect(p.x).toBeLessThan(.3);
      expect(Math.abs(p.y)).toBeLessThan(1);
    }
    for (const t of [.1, .5, .9]) {
      const delta = view.camPos.clone().sub(curve.getPointAt(t));
      expect(['s', 'se', 'sw', 'e', 'w']).toContain(travelerDirection(heading.x, heading.z, delta.x, delta.z));
    }
    const refit = overviewMapView(1.5, points, { ...opts, bearingRad: view.bearingRad, rightOccludedRatio: .2 });
    expect(refit.camPos.clone().sub(refit.target).normalize().distanceTo(view.camPos.clone().sub(view.target).normalize())).toBeLessThan(.001);
  });
  it('chooses a stable bearing over route bends and retains ordinary views for a zero-length route', () => {
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 5), new THREE.Vector3(2, 1, 2), new THREE.Vector3(-1, 0, -2), new THREE.Vector3(0, 0, -5)]);
    const points = curve.getSpacedPoints(20);
    const view = routeFacingMapView(1.5, points, curve, { tiltDeg: 47 });
    expect(routeFacingMapView(1.5, points, curve, { tiltDeg: 47 }).bearingRad).toBe(view.bearingRad);
    let backs = 0;
    for (let i = 1; i <= 9; i++) {
      const t = i / 10, tangent = curve.getPointAt(t + .02).sub(curve.getPointAt(t - .02));
      const camera = view.camPos.clone().sub(curve.getPointAt(t));
      if (tangent.x * camera.x + tangent.z * camera.z < 0) backs++;
    }
    expect(backs).toBe(0);
    const point = new THREE.Vector3();
    const still = routeFacingMapView(1.5, [point], new THREE.LineCurve3(point, point));
    expect(Number.isFinite(still.camPos.length())).toBe(true);
    expect(still.bearingRad).toBe(0);
  });
});
