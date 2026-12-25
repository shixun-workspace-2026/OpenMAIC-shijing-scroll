/** Keep footfalls tied to route progress, including eased starts, stops and replay. */
export function advanceTravelerStride(phase: number, progressDelta: number, baseDuration: number) {
  return (phase + Math.max(0, progressDelta) * baseDuration / 0.62) % 1;
}

export function travelerFrame(phase: number, count: number) {
  return Math.min(count - 1, Math.floor(Math.max(0, phase) * count));
}

/** The route ink is raised for legibility; only the walking figure belongs on the ground. */
export function travelerFootHeight(routeHeight: number, groundHeight: number, onWater: boolean) {
  return onWater ? routeHeight : groundHeight + 0.012;
}

export const TRAVELER_DIRECTIONS = ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'] as const;
export type TravelerDirection = (typeof TRAVELER_DIRECTIONS)[number];
export const TRAVELER_ATLAS = {
  src: '/poetry/characters/traveler/scholar-25d-v2.webp',
  columns: 17,
  rows: 8,
  walkFrames: 16,
  width: 160,
  height: 192,
  foot: 180 / 192,
} as const;

export const BOAT_ATLAS = {
  src: '/poetry/characters/traveler/scholar-boat-25d-v6.webp',
  columns: 25,
  rows: 8,
  rowFrames: 24,
  width: 256,
  height: 192,
  waterline: 140 / 192,
} as const;

/** A full stroke takes longer than a step; mooring and camera movement add no strokes. */
export function advanceBoatStroke(phase: number, progressDelta: number, baseDuration: number) {
  return (phase + Math.max(0, progressDelta) * baseDuration / 1.25) % 1;
}

export function boatAtlasFrame(direction: TravelerDirection, phase: number, rowing: boolean) {
  const column = rowing ? 1 + travelerFrame(phase, BOAT_ATLAS.rowFrames) : 0;
  const row = TRAVELER_DIRECTIONS.indexOf(direction);
  return { column, row, x: -column * 100 / BOAT_ATLAS.columns, y: -row * 100 / BOAT_ATLAS.rows };
}

/** Camera yaw, rather than slope or zoom, determines which painted view is seen. */
export function travelerDirection(
  headingX: number,
  headingZ: number,
  cameraX: number,
  cameraZ: number,
  previous: TravelerDirection = 'se',
): TravelerDirection {
  const headingLength = Math.hypot(headingX, headingZ);
  const cameraLength = Math.hypot(cameraX, cameraZ);
  if (headingLength < 1e-6 || cameraLength < 1e-6) return previous;
  const right = (headingX * cameraZ - headingZ * cameraX) / (headingLength * cameraLength);
  const toward = (headingX * cameraX + headingZ * cameraZ) / (headingLength * cameraLength);
  const angle = Math.atan2(right, toward);
  const oldAngle = TRAVELER_DIRECTIONS.indexOf(previous) * Math.PI / 4;
  const difference = Math.atan2(Math.sin(angle - oldAngle), Math.cos(angle - oldAngle));
  // Seven extra degrees keep a tangent or a hand-operated camera from chattering
  // between neighboring views at each 22.5-degree boundary.
  if (Math.abs(difference) <= Math.PI / 8 + 7 * Math.PI / 180) return previous;
  const index = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
  return TRAVELER_DIRECTIONS[index];
}

/**
 * Keep the walking figure readable in the default map view.
 *
 * The atlas has useful front and three-quarter front paintings, but a route
 * that leaves the camera selects the pure back rows. That made the scholar
 * look like a back-facing marker until the user rotated the whole map. For a
 * walker, bias those three rear directions toward their matching front view.
 * Boats keep the physical direction selected by travelerDirection.
 */
export function travelerFrontBiasedDirection(direction: TravelerDirection): TravelerDirection {
  if (direction === 'n') return 's';
  if (direction === 'ne') return 'se';
  if (direction === 'nw') return 'sw';
  return direction;
}

export function travelerAtlasFrame(direction: TravelerDirection, phase: number, walking: boolean) {
  const column = walking ? 1 + travelerFrame(phase, TRAVELER_ATLAS.walkFrames) : 0;
  const row = TRAVELER_DIRECTIONS.indexOf(direction);
  return { column, row, x: -column * 100 / TRAVELER_ATLAS.columns, y: -row * 100 / TRAVELER_ATLAS.rows };
}
