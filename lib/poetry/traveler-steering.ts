import type { Curve, Vector3 } from 'three';

export interface TravelerSteeringProfile {
  /** World-space yaw measured from +Z towards +X, independent of the camera. */
  headings: Float64Array;
  bends: Float32Array;
  length: number;
  lookDistance: number;
}

export const wrappedAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Keep visible low-FPS frames in real time, but never catch up across a background pause. */
export function travelerFrameDelta(elapsed: number, previous: number | null, hidden = false) {
  if (previous === null || hidden) return 0;
  const dt = elapsed - previous;
  return !Number.isFinite(dt) ? 0 : Math.max(0, Math.min(.25, dt));
}

/** DEM bank/cliff samples describe terrain, not local river currents. Cruise per leg. */
export function travelerWaterPace(netDeltaM: number) {
  if (netDeltaM < -120) return { speed: 1.16, animation: 'boat-fast' as const };
  if (netDeltaM > 120) return { speed: .88, animation: 'boat-slow' as const };
  return { speed: 1, animation: 'boat' as const };
}

/** Precompute a short, distance-based preview without changing the route itself. */
export function buildTravelerSteering(
  curve: Pick<Curve<Vector3>, 'getLength' | 'getPointAt'>,
  onWater: boolean,
): TravelerSteeringProfile {
  const length = curve.getLength();
  const lookDistance = Math.min(onWater ? 0.42 : 0.24, length * 0.12);
  const intervals = Math.min(1024, Math.max(64, Math.ceil(length / 0.05)));
  const headings = new Float64Array(intervals + 1);
  const bends = new Float32Array(intervals + 1);
  if (length < 1e-6) {
    headings.fill(Math.PI / 2);
    return { headings, bends, length, lookDistance };
  }
  const window = lookDistance / length;
  const headingAt = (t: number) => {
    const a = curve.getPointAt(Math.max(0, t - window * 0.35));
    const b = curve.getPointAt(Math.min(1, t + window * 0.65));
    if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-7) return null;
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  for (let i = 0; i <= intervals; i++) {
    const t = i / intervals;
    const current = headingAt(t);
    headings[i] = current ?? (i ? headings[i - 1] : Math.PI / 2);
    // Look both into and out of the bend, so braking begins before its apex.
    const before = headingAt(Math.max(0, t - window * 0.65)) ?? headings[i];
    const after = headingAt(Math.min(1, t + window)) ?? headings[i];
    const incoming = wrappedAngle(headings[i] - before);
    const outgoing = wrappedAngle(after - headings[i]);
    // Sum the absolute local changes: an S-bend must not cancel its two turns.
    bends[i] = Math.min(Math.PI, Math.abs(incoming) + Math.abs(outgoing));
  }
  return { headings, bends, length, lookDistance };
}

export function sampleTravelerSteering(profile: TravelerSteeringProfile, progress: number) {
  const position = Math.max(0, Math.min(1, progress)) * (profile.headings.length - 1);
  const a = Math.floor(position);
  const b = Math.min(a + 1, profile.headings.length - 1);
  const fraction = position - a;
  return {
    heading: wrappedAngle(
      profile.headings[a] + wrappedAngle(profile.headings[b] - profile.headings[a]) * fraction,
    ),
    bend: profile.bends[a] + (profile.bends[b] - profile.bends[a]) * fraction,
  };
}

/** Mild braking at sharp bends; straight sections retain the existing speed. */
export function travelerBendSpeed(bend: number, onWater: boolean) {
  const amount = Math.max(0, Math.min(1, (Math.abs(bend) - Math.PI / 12) / (Math.PI / 2)));
  const eased = amount * amount * (3 - 2 * amount);
  return 1 - eased * (onWater ? 0.18 : 0.24);
}

export function smoothTravelerSpeed(current: number, target: number, dt: number) {
  const duration = target < current ? 0.1 : 0.24;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / duration));
}

/** Rate-limited shortest turn. Camera yaw is applied separately when selecting artwork. */
export function turnTravelerHeading(
  previous: number | null,
  target: number,
  dt: number,
  onWater: boolean,
) {
  if (previous === null) return wrappedAngle(target);
  const elapsed = Math.max(0, Math.min(dt, 0.25));
  const delta = wrappedAngle(target - previous);
  const damped = delta * (1 - Math.exp(-elapsed / (onWater ? 0.085 : 0.055)));
  const limit = (((onWater ? 240 : 360) * Math.PI) / 180) * elapsed;
  return wrappedAngle(previous + Math.max(-limit, Math.min(limit, damped)));
}
