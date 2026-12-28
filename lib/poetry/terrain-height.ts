// The grid is aligned with projectChina's padded 916 × 692 Mercator rectangle.
export const TERRAIN_COLS = 8;
export const TERRAIN_ROWS = 6;
export const TERRAIN_WIDTH = 916 * 0.085;
export const TERRAIN_DEPTH = 692 * 0.085;
const N = 64;
const FINE = 192;
const STRIDE = TERRAIN_COLS * N + 1;
const BASE_LENGTH = STRIDE * (TERRAIN_ROWS * N + 1);

export interface TerrainPatch {
  col: number;
  row: number;
  segments: number;
  heights: Float32Array;
  metres: Float32Array;
}

function height(m: number) {
  return 0.00048 * m + 0.06 * Math.log1p(m / 350);
}

// Same diagonal as PlaneGeometry, so even a point on a steep facet stays on the mesh.
function interpolate(values: Float32Array, n: number, x: number, y: number) {
  const i = Math.min(n - 1, Math.floor(x));
  const j = Math.min(n - 1, Math.floor(y));
  const dx = x - i,
    dy = y - j;
  const a = j * (n + 1) + i,
    b = a + n + 1;
  return dx + dy <= 1
    ? values[a] * (1 - dx - dy) + values[a + 1] * dx + values[b] * dy
    : values[b + 1] * (dx + dy - 1) + values[b] * (1 - dx) + values[a + 1] * (1 - dy);
}

/** Interpolate the same triangles as the displayed mesh, including optional display-only edits. */
export function sampleTerrainHeight(patches: readonly TerrainPatch[], x: number, z: number) {
  const u = Math.min(TERRAIN_COLS, Math.max(0, (x / TERRAIN_WIDTH + .5) * TERRAIN_COLS));
  const v = Math.min(TERRAIN_ROWS, Math.max(0, (z / TERRAIN_DEPTH + .5) * TERRAIN_ROWS));
  const col = Math.min(TERRAIN_COLS - 1, Math.floor(u));
  const row = Math.min(TERRAIN_ROWS - 1, Math.floor(v));
  const tile = patches[row * TERRAIN_COLS + col];
  return interpolate(tile.heights, tile.segments, (u - col) * tile.segments, (v - row) * tile.segments);
}

export function decodeTerrain(buffer: ArrayBuffer) {
  const values = new Uint16Array(buffer);
  const record = 1 + (FINE + 1) ** 2;
  if (values.length < BASE_LENGTH || (values.length - BASE_LENGTH) % record) {
    throw new Error('Invalid terrain grid length');
  }
  const patches: TerrainPatch[] = [];
  for (let row = 0; row < TERRAIN_ROWS; row++) {
    for (let col = 0; col < TERRAIN_COLS; col++) {
      const metres = new Float32Array((N + 1) ** 2);
      for (let y = 0; y <= N; y++) {
        const start = (row * N + y) * STRIDE + col * N;
        metres.set(values.subarray(start, start + N + 1), y * (N + 1));
      }
      patches.push({ row, col, segments: N, metres, heights: metres.map(height) });
    }
  }
  for (let offset = BASE_LENGTH; offset < values.length; offset += record) {
    const col = values[offset] & 255,
      row = values[offset] >> 8;
    if (col >= TERRAIN_COLS || row >= TERRAIN_ROWS) throw new Error('Invalid terrain patch');
    const index = row * TERRAIN_COLS + col,
      coarse = patches[index];
    const metres = Float32Array.from(values.subarray(offset + 1, offset + record));
    const heights = metres.map(height);
    // Blend the outer three rows into the common, coarser edge on both sides.
    for (let j = 0; j <= FINE; j++) {
      for (let i = 0; i <= FINE; i++) {
        const edge = Math.min(i, j, FINE - i, FINE - j);
        if (edge >= 3) continue;
        const k = j * (FINE + 1) + i;
        const blend = (3 - edge) / 3;
        for (const [dst, src] of [
          [heights, coarse.heights],
          [metres, coarse.metres],
        ]) {
          dst[k] += blend * (interpolate(src, N, i / 3, j / 3) - dst[k]);
        }
      }
    }
    patches[index] = { row, col, segments: FINE, metres, heights };
  }
  function sample(x: number, z: number, field: 'heights' | 'metres') {
    const u = Math.min(TERRAIN_COLS, Math.max(0, (x / TERRAIN_WIDTH + 0.5) * TERRAIN_COLS));
    const v = Math.min(TERRAIN_ROWS, Math.max(0, (z / TERRAIN_DEPTH + 0.5) * TERRAIN_ROWS));
    const col = Math.min(TERRAIN_COLS - 1, Math.floor(u));
    const row = Math.min(TERRAIN_ROWS - 1, Math.floor(v));
    const tile = patches[row * TERRAIN_COLS + col];
    const n = tile.segments;
    return interpolate(tile[field], n, (u - col) * n, (v - row) * n);
  }
  return {
    patches,
    at: (x: number, z: number) => sample(x, z, 'heights'),
    metres: (x: number, z: number) => Math.round(sample(x, z, 'metres')),
  };
}

export type Terrain = ReturnType<typeof decodeTerrain>;

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
export const CONTEXT_UV_SCALE = [
  63.5 / 360,
  (mercator(54) - mercator(17.2)) / (2 * Math.PI),
] as const;
export const CONTEXT_UV_ORIGIN = [(72.5 + 180) / 360, (1 - mercator(17.2) / Math.PI) / 2] as const;

/** Global Mercator surroundings use the same scale and height units as the atlas. */
export function decodeTerrainContext(buffer: ArrayBuffer) {
  const metres = new Uint16Array(buffer);
  if (metres.length !== 257 * 257) throw new Error('Invalid surrounding terrain grid');
  const heights = Float32Array.from(metres, height);
  const width = TERRAIN_WIDTH / CONTEXT_UV_SCALE[0];
  const depth = TERRAIN_DEPTH / CONTEXT_UV_SCALE[1];
  const centerX = width * (0.5 - CONTEXT_UV_ORIGIN[0]) - TERRAIN_WIDTH / 2;
  const centerZ = depth * (0.5 - CONTEXT_UV_ORIGIN[1]) + TERRAIN_DEPTH / 2;
  return {
    heights,
    width,
    depth,
    centerX,
    centerZ,
    at(x: number, z: number) {
      const u = Math.min(1, Math.max(0, (x - centerX) / width + 0.5));
      const v = Math.min(1, Math.max(0, (z - centerZ) / depth + 0.5));
      return interpolate(heights, 256, u * 256, v * 256);
    },
  };
}
export type TerrainContext = ReturnType<typeof decodeTerrainContext>;
