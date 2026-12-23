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

  const direction = new THREE.Vector3(0, Math.cos(Math.PI / 7.2), Math.sin(Math.PI / 7.2));
  const right = new THREE.Vector3(1, 0, 0);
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
  // Shift camera target eastward so the fitted silhouette centers cleanly in the left visible area.
  if (rightOccluded > 0.001) {
    target.addScaledVector(right, -centerX * distance * tanX);
  }
  return { target, camPos: target.clone().addScaledVector(direction, distance) };
}
