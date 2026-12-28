import { Vector3 } from 'three';

/** Display-only connections from geographic pins to safe traveler berths/aprons.
 * Keep the supplied travel points, timing and collision clearance unchanged.
 */
export function completeRouteInk(
  points: readonly Vector3[],
  from: { wx: number; wz: number }, to: { wx: number; wz: number },
  heightAt: (x: number, z: number) => number,
) {
  if (!points.length) return { departure: [], arrival: [], full: [] };
  const pin = (site: { wx: number; wz: number }) => new Vector3(site.wx, heightAt(site.wx, site.wz) + .045, site.wz);
  const connect = (a: Vector3, b: Vector3) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 1e-5) return [];
    const steps = Math.max(1, Math.ceil(length / .06));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, p = a.clone().lerp(b, t);
      // Follow the terrain between endpoints without a vertical seam at the berth.
      const liftA = a.y - heightAt(a.x, a.z), liftB = b.y - heightAt(b.x, b.z);
      p.y = heightAt(p.x, p.z) + liftA * (1 - t) + liftB * t;
      return p;
    });
  };
  const departure = connect(pin(from), points[0]);
  const arrival = connect(points[points.length - 1], pin(to));
  return { departure, arrival, full: [...departure.slice(0, -1), ...points, ...arrival.slice(1)] };
}
