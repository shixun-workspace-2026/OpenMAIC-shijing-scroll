import type { Curve, Vector3 } from 'three';
import { SKIFF_MAX_SCALE } from './skiff-placement';
import { buildTravelerSteering, sampleTravelerSteering, wrappedAngle } from './traveler-steering';

export interface SkiffNavigationProfile {
  readonly heights: Float32Array;
  readonly waterHeights: Float32Array;
  readonly scales: Float32Array;
  readonly headings: Float64Array;
  readonly points: readonly Vector3[];
  readonly scale: number;
}

/** A fixed-size boat follows a calm channel; the display terrain yields around its swept hull. */
export function buildSkiffNavigation(
  curve: Pick<Curve<Vector3>, 'getLength' | 'getPointAt'>,
  terrain: { at(x: number, z: number): number },
  maxScale = SKIFF_MAX_SCALE,
): SkiffNavigationProfile {
  const length = curve.getLength();
  const intervals = Math.min(4096, Math.max(64, Math.ceil(length / .06)));
  const step = Math.max(1e-5, length / intervals);
  const waterHeights = new Float32Array(intervals + 1);
  const headings = new Float64Array(intervals + 1);
  const scales = new Float32Array(intervals + 1).fill(maxScale);
  const points: Vector3[] = [];
  const steering = buildTravelerSteering(curve, true);
  for (let i = 0; i <= intervals; i++) {
    const p = curve.getPointAt(i / intervals);
    points.push(p);
    waterHeights[i] = Math.min(terrain.at(p.x, p.z), p.y - .058);
    const heading = sampleTravelerSteering(steering, i / intervals).heading;
    headings[i] = i ? headings[i - 1] + wrappedAngle(heading - headings[i - 1]) : heading;
  }
  // Cut only the local display valley. A low river grade prevents following individual DEM spikes.
  const slope = .06;
  for (let i = 1; i <= intervals; i++) waterHeights[i] = Math.min(waterHeights[i], waterHeights[i - 1] + step * slope);
  for (let i = intervals - 1; i >= 0; i--) waterHeights[i] = Math.min(waterHeights[i], waterHeights[i + 1] + step * slope);
  // Distance-based turning gives the terrain sweep and rendered boat exactly the same heading.
  for (let i = 1; i <= intervals; i++) headings[i] = headings[i - 1] +
    Math.max(-step * 2.5, Math.min(step * 2.5, headings[i] - headings[i - 1]));
  return { heights: Float32Array.from(waterHeights, y => y + .065), waterHeights, scales,
    headings, points, scale: maxScale };
}

export function sampleSkiffNavigation(profile: SkiffNavigationProfile, progress: number) {
  const index = Math.max(0, Math.min(1, progress)) * (profile.heights.length - 1);
  const a = Math.floor(index), b = Math.min(a + 1, profile.heights.length - 1), t = index - a;
  return { height: profile.heights[a] + (profile.heights[b] - profile.heights[a]) * t,
    maxScale: profile.scale,
    heading: profile.headings[a] + (profile.headings[b] - profile.headings[a]) * t };
}
