/** Shared by rendering and mooring: zoom changes the miniature's size, never its berth. */
export const SKIFF_MIN_SCALE = 0.52;
export const SKIFF_MAX_SCALE = 1.48;
/** Keep a docked landmark and its skiff at compatible miniature sizes throughout that route. */
export const SKIFF_BERTH_MAX_SCALE = 0.88;
// The shipped hull spans x=±0.214, z=-0.602..0.585, including its canopy.
export const SKIFF_HULL_RADIUS = 0.64;
export const SKIFF_HALF_WIDTH = 0.22;
export const SKIFF_HALF_LENGTH = 0.61;
export const SKIFF_MOORING_CLEARANCE = SKIFF_HULL_RADIUS * SKIFF_BERTH_MAX_SCALE + 0.12;

export function skiffRenderScale(cameraDistance: number, maxScale = SKIFF_MAX_SCALE) {
  return Math.max(SKIFF_MIN_SCALE, Math.min(maxScale, cameraDistance / 21.5));
}
