import * as THREE from 'three';

export interface MapView {
  target: THREE.Vector3;
  camPos: THREE.Vector3;
}

export interface OverviewMapOptions {
  /** Fraction of the viewport width occluded on the right (e.g., 0.3 for a floating drawer). */
  readonly rightOccludedRatio?: number;
  /** Target fill ratio of the available width (default 0.84). */
  readonly fillX?: number;
  /** Target fill ratio of the available height (default 0.80). */
  readonly fillY?: number;
  /**
   * When true, keep `target` at the true geometric center of `points` and rely on
   * `applyCameraViewportOffset` to center the projection in the unobstructed left viewport.
   */
  readonly useViewOffset?: boolean;
  /**
   * Camera polar tilt angle from straight-down vertical, in degrees (default 25 = 65° top-down).
   * Larger values (e.g. 46–50) give a scenic 3D sand-table view for routes & valleys.
   */
  readonly tiltDeg?: number;
  /** Horizontal camera bearing; omitted keeps the existing north-up composition. */
  readonly bearingRad?: number;
}

/**
 * Shift the camera's projection principal point so `controls.target` renders cleanly
 * centered inside `[0, viewportWidth * (1 - rightOccludedRatio)]` while OrbitControls
 * still orbits strictly around the true 3D point.
 */
export function applyCameraViewportOffset(
  camera: THREE.PerspectiveCamera,
  viewportWidth: number,
  viewportHeight: number,
  rightOccludedRatio: number,
): void {
  const w = Math.max(1, viewportWidth);
  const h = Math.max(1, viewportHeight);
  const clamped = THREE.MathUtils.clamp(rightOccludedRatio, 0, 0.45);
  camera.aspect = w / h;
  if (clamped <= 0.001) {
    camera.clearViewOffset();
  } else {
    const offsetX = w * clamped * 0.5;
    camera.setViewOffset(w, h, offsetX, 0, w, h);
  }
  camera.updateProjectionMatrix();
}

/** Fit the country itself, rather than the rectangular elevation tile coverage. */
export function overviewMapView(
  aspect: number,
  points: readonly THREE.Vector3[],
  options?: OverviewMapOptions,
): MapView {
  const rightOccluded = THREE.MathUtils.clamp(options?.rightOccludedRatio ?? 0, 0, 0.55);
  const fillX = options?.fillX ?? 0.84;
  const fillY = options?.fillY ?? 0.8;
  const availHalfX = 1 - rightOccluded;
  const centerX = -rightOccluded;

  const tiltRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(options?.tiltDeg ?? 25, 10, 62));
  const bearing = options?.bearingRad ?? 0;
  const direction = new THREE.Vector3(Math.sin(bearing) * Math.sin(tiltRad), Math.cos(tiltRad), Math.cos(bearing) * Math.sin(tiltRad));
  const right = new THREE.Vector3(Math.cos(bearing), 0, -Math.sin(bearing));
  const up = new THREE.Vector3().crossVectors(direction, right);
  const target = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  const tanY = Math.tan(THREE.MathUtils.degToRad(20));
  const tanX = tanY * Math.max(0.1, aspect);
  let distance = 1;
  // First fit and center symmetrically within the available width (availHalfX * fillX) and height.
  for (let pass = 0; pass < 8; pass++) {
    distance = 1;
    for (const point of points) {
      const p = point.clone().sub(target);
      distance = Math.max(
        distance,
        p.dot(direction) + Math.abs(p.dot(right)) / (tanX * availHalfX * fillX),
        p.dot(direction) + Math.abs(p.dot(up)) / (tanY * fillY),
      );
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const point of points) {
      const p = point.clone().sub(target);
      const depth = distance - p.dot(direction);
      const x = p.dot(right) / (depth * tanX);
      const y = p.dot(up) / (depth * tanY);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    if (pass < 7) {
      target.addScaledVector(right, (minX + maxX) * 0.5 * distance * tanX);
      target.addScaledVector(up, (minY + maxY) * 0.5 * distance * tanY);
    }
  }
  // Shift camera target eastward only when the caller is not using camera.setViewOffset.
  if (rightOccluded > 0.001 && !options?.useViewOffset) {
    target.addScaledVector(right, -centerX * distance * tanX);
  }
  return { target, camPos: target.clone().addScaledVector(direction, distance) };
}

/** Choose one stable side-front view for a walking leg, rather than chasing the person each frame. */
export function routeFacingMapView(
  aspect: number, points: readonly THREE.Vector3[],
  curve: Pick<THREE.Curve<THREE.Vector3>, 'getPointAt'>,
  options?: OverviewMapOptions,
): MapView & { bearingRad: number } {
  const start = curve.getPointAt(.1), end = curve.getPointAt(.9);
  const heading = end.clone().sub(start).setY(0);
  if (heading.lengthSq() < 1e-8) return { ...overviewMapView(aspect, points, options), bearingRad: options?.bearingRad ?? 0 };
  const routeBearing = Math.atan2(heading.x, heading.z);
  const candidates = [-60, -45, 45, 60].map(degrees => {
    const angle = routeBearing + THREE.MathUtils.degToRad(degrees);
    const bearingRad = Math.atan2(Math.sin(angle), Math.cos(angle));
    const view = overviewMapView(aspect, points, { ...options, bearingRad });
    let score = -Math.abs(bearingRad) * .01;
    // Score the actual bends and camera-to-person rays, not just the geographic endpoint chord.
    for (let i = 1; i <= 9; i++) {
      const t = i / 10, p = curve.getPointAt(t);
      const tangent = curve.getPointAt(t + .025).sub(curve.getPointAt(t - .025)).setY(0).normalize();
      const towardCamera = view.camPos.clone().sub(p).setY(0).normalize();
      const toward = tangent.dot(towardCamera);
      score -= Math.max(0, -toward) * 5 + Math.abs(toward - .5);
    }
    return { ...view, bearingRad, score };
  });
  const best = candidates[0].score >= candidates[1].score ? candidates[0] : candidates[1];
  return { target: best.target, camPos: best.camPos, bearingRad: best.bearingRad };
}
