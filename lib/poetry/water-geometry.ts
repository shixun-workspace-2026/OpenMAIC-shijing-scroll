import * as THREE from 'three';

export interface WaterGeometryFeature {
  readonly name: string;
  readonly type: 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
  readonly coordinates: number[][] | number[][][] | number[][][][];
}

export interface WaterGeometryData {
  readonly rivers: readonly WaterGeometryFeature[];
  readonly lakes: readonly WaterGeometryFeature[];
}

export interface WaterTerrain {
  at(x: number, z: number): number;
  waterAt?(x: number, z: number): number;
  waterWidthAt?(x: number, z: number, width: number): number;
}

export type WaterProjector = (lng: number, lat: number) => readonly [number, number];

export type RiverDisplayTier = 'main' | 'regional' | 'local';

// Cartographic tiers are curated for this map; the current GeoJSON has no stream-order field.
const MAIN_RIVERS = new Set([
  'Chang Jiang',
  'Yangtze',
  'Huang',
  'Heilong Jiang',
  'Songhua',
  'Tarim',
  'Xi',
]);

const REGIONAL_RIVERS = new Set([
  'Dadu',
  'Fen',
  'Fuchun',
  'Gan',
  'Grand Canal',
  'Han',
  'Hongshui',
  'Huai',
  'Jialing',
  'Jinsha',
  'Lancang',
  'Liao',
  'Min',
  'Nen',
  'Tongtian',
  'Wei',
  'Wu',
  'Xiang',
  'Xun',
  'Yalong',
  'Yarlung',
  'Yuan',
]);

export function riverDisplayTier(name: string): RiverDisplayTier {
  if (MAIN_RIVERS.has(name)) return 'main';
  if (REGIONAL_RIVERS.has(name)) return 'regional';
  return 'local';
}

// These are visual map widths, not surveyed river widths.
const RIVER_WIDTH: Record<RiverDisplayTier, number> = {
  main: 0.135,
  regional: 0.088,
  local: 0.056,
};

const WATER_LIFT = 0.012;
const LAKE_TEXTURE_SIZE = 160;
const SHORE_PADDING = 9;
const NORMAL_TEXTURE_SIZE = 64;

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vWaterUv;
  varying vec3 vWaterNormal;

  void main() {
    vWaterUv = uv;
    vWaterNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uIsLake;
  uniform float uHasShoreMask;
  uniform sampler2D uShoreMask;
  uniform sampler2D uNormalMap0;
  uniform sampler2D uNormalMap1;
  uniform vec2 uFlowDirection;
  uniform vec3 uDeepColor;
  uniform vec3 uLightColor;
  uniform vec3 uShoreColor;
  varying vec2 vWaterUv;
  varying vec3 vWaterNormal;

  void main() {
    vec3 normal = normalize(vWaterNormal);
    float softLight = 0.90 + 0.10 * abs(normal.y);
    vec2 flowDirection = normalize(uFlowDirection);
    vec2 normalUv = vWaterUv * (uIsLake > 0.5 ? vec2(1.15) : vec2(0.85, 1.0));

    // Cross-fade two phase-shifted normal maps so the repeat never visibly resets.
    float flowPhase = fract(uTime * uFlowSpeed * 0.08);
    float secondPhase = fract(flowPhase + 0.5);
    float phaseBlend = abs(flowPhase * 2.0 - 1.0);
    vec3 normal0 = texture2D(uNormalMap0, normalUv + flowDirection * flowPhase).xyz * 2.0 - 1.0;
    vec3 normal1 = texture2D(uNormalMap1, normalUv + flowDirection * secondPhase).xyz * 2.0 - 1.0;
    vec3 waveNormal = normalize(mix(normal0, normal1, phaseBlend));
    float glint = pow(
      max(0.0, dot(waveNormal, normalize(vec3(0.43, 0.28, 0.86)))),
      18.0
    );
    float ripple = abs(waveNormal.x * 0.58 + waveNormal.y * 0.42);
    vec3 color = uDeepColor;
    float alpha = 0.88;

    if (uIsLake < 0.5) {
      float center = 1.0 - abs(vWaterUv.y - 0.5) * 2.0;
      float edgeFade = smoothstep(0.0, 0.13, vWaterUv.y)
        * (1.0 - smoothstep(0.87, 1.0, vWaterUv.y));
      float highlight = 0.06 + center * 0.10 + glint * 0.25 + ripple * 0.06;
      color = mix(uDeepColor, uLightColor, highlight) * softLight;
      alpha = edgeFade * (0.79 + center * 0.12);
    } else {
      float shoreMask = uHasShoreMask > 0.5 ? texture2D(uShoreMask, vWaterUv).r : 1.0;
      float interior = smoothstep(0.34, 0.88, shoreMask);
      color = mix(uShoreColor, uDeepColor, interior);
      color = mix(color, uLightColor, 0.02 + ripple * 0.035 + glint * 0.14);
      color *= softLight;
      alpha = mix(0.60, 0.86, interior);
    }

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function validLine(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1]),
    )
  );
}

function validRing(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length >= 4 &&
    value.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1]),
    )
  );
}

function toWorldPoints(line: readonly number[][], project: WaterProjector): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  for (const [lng, lat] of line) {
    const [x, z] = project(lng, lat);
    const next = new THREE.Vector2(x, z);
    if (points.length === 0 || points[points.length - 1].distanceToSquared(next) > 1e-10) {
      points.push(next);
    }
  }
  return points;
}

function smoothRiverPoints(points: readonly THREE.Vector2[]): THREE.Vector2[] {
  if (points.length < 3) return [...points];
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(point.x, 0, point.y)),
    false,
    'centripetal',
  );
  const samples = Math.min(12000, Math.max(points.length * 2, Math.ceil(curve.getLength() / 0.22)));
  return curve.getSpacedPoints(samples).map((point) => new THREE.Vector2(point.x, point.z));
}

const riverCenterlineCache = new WeakMap<WaterGeometryFeature, WeakMap<WaterProjector, THREE.Vector2[][]>>();

/** Navigation and rendering share these exact sampled curves; do not re-spline a route subset. */
export function riverFeatureCenterlines(feature: WaterGeometryFeature, project: WaterProjector): THREE.Vector2[][] {
  let projected = riverCenterlineCache.get(feature);
  if (!projected) { projected = new WeakMap(); riverCenterlineCache.set(feature, projected); }
  let lines = projected.get(project);
  if (!lines) {
    lines = riverLines(feature).map(line => smoothRiverPoints(toWorldPoints(line, project)));
    projected.set(project, lines);
  }
  return lines;
}

export function riverCenterlines(water: WaterGeometryData | null | undefined, project: WaterProjector): THREE.Vector2[][] {
  return water?.rivers.flatMap(feature => riverFeatureCenterlines(feature, project)) ?? [];
}

function orientRiverDownhill(
  points: readonly THREE.Vector2[],
  terrain: WaterTerrain,
): THREE.Vector2[] {
  if (points.length < 2) return [...points];
  const start = points[0];
  const end = points[points.length - 1];
  return terrain.at(start.x, start.y) + 1e-4 < terrain.at(end.x, end.y)
    ? [...points].reverse()
    : [...points];
}

function ribbonGeometry(
  points: readonly THREE.Vector2[],
  width: number,
  terrain: WaterTerrain,
  lift: number,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let distanceAlongRiver = 0;

  for (let i = 0; i < points.length; i++) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = next.clone().sub(previous).normalize();
    if (tangent.lengthSq() < 1e-8) tangent.copy(next).sub(points[i]).normalize();
    if (tangent.lengthSq() < 1e-8) tangent.set(1, 0);

    if (i > 0) distanceAlongRiver += points[i].distanceTo(points[i - 1]);
    const normal = new THREE.Vector2(-tangent.y, tangent.x);
    const point = points[i];
    const halfWidth = (terrain.waterWidthAt?.(point.x, point.y, width) ?? width) / 2;
    const left = point.clone().addScaledVector(normal, halfWidth);
    const right = point.clone().addScaledVector(normal, -halfWidth);
    // Water belongs in the channel floor. Sampling both banks here made the
    // surface slope across the river and visibly bridge valley shoulders.
    const waterY = (terrain.waterAt?.(point.x, point.y) ?? terrain.at(point.x, point.y)) + lift;
    positions.push(left.x, waterY, left.y, right.x, waterY, right.y);
    // U follows the centerline, V crosses the river from bank to bank.
    uvs.push(distanceAlongRiver, 0, distanceAlongRiver, 1);

    if (i > 0) {
      const current = i * 2;
      const previousIndex = current - 2;
      indices.push(
        previousIndex,
        current,
        previousIndex + 1,
        previousIndex + 1,
        current,
        current + 1,
      );
    }
  }

  if (positions.length < 12) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function normalizedRing(ring: readonly number[][], project: WaterProjector): THREE.Vector2[] {
  const coordinates =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring;
  return coordinates.map(([lng, lat]) => {
    const [x, z] = project(lng, lat);
    return new THREE.Vector2(x, z);
  });
}

function createShoreMask(
  rings: readonly (readonly THREE.Vector2[])[],
  bounds: { minX: number; minZ: number; width: number; depth: number },
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = LAKE_TEXTURE_SIZE;
  maskCanvas.height = LAKE_TEXTURE_SIZE;
  const maskContext = maskCanvas.getContext('2d');
  if (!maskContext) return null;

  const innerSize = LAKE_TEXTURE_SIZE - SHORE_PADDING * 2;
  maskContext.beginPath();
  for (const ring of rings) {
    if (ring.length < 3) continue;
    ring.forEach((point, index) => {
      const x = SHORE_PADDING + ((point.x - bounds.minX) / bounds.width) * innerSize;
      const y =
        LAKE_TEXTURE_SIZE - SHORE_PADDING - ((point.y - bounds.minZ) / bounds.depth) * innerSize;
      if (index === 0) maskContext.moveTo(x, y);
      else maskContext.lineTo(x, y);
    });
    maskContext.closePath();
  }
  maskContext.fillStyle = '#fff';
  maskContext.fill('evenodd');

  const softenedCanvas = document.createElement('canvas');
  softenedCanvas.width = LAKE_TEXTURE_SIZE;
  softenedCanvas.height = LAKE_TEXTURE_SIZE;
  const softenedContext = softenedCanvas.getContext('2d');
  if (!softenedContext) return null;
  softenedContext.filter = 'blur(5px)';
  softenedContext.drawImage(maskCanvas, 0, 0);

  const texture = new THREE.CanvasTexture(softenedCanvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createNormalTexture(seed: number): THREE.DataTexture {
  const size = NORMAL_TEXTURE_SIZE;
  const heights = new Float32Array(size * size);
  const pixels = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  const heightAt = (u: number, v: number) =>
    Math.sin(tau * (v * 5 + u + seed * 0.19)) * 0.42 +
    Math.sin(tau * (v * 9 - u * 2 + seed * 0.31)) * 0.26 +
    Math.sin(tau * (u * 3 + v * 2 + seed * 0.47)) * 0.16;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightAt(x / size, y / size);
    }
  }

  const du = 1 / size;
  const dv = 1 / size;
  const wrapped = (value: number) => (value + size) % size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = heights[y * size + wrapped(x - 1)];
      const right = heights[y * size + wrapped(x + 1)];
      const above = heights[wrapped(y - 1) * size + x];
      const below = heights[wrapped(y + 1) * size + x];
      const nx = -((right - left) / (2 * du)) * 0.012;
      const ny = -((below - above) / (2 * dv)) * 0.012;
      const length = Math.hypot(nx, ny, 1);
      const offset = (y * size + x) * 4;
      pixels[offset] = Math.round(((nx / length) * 0.5 + 0.5) * 255);
      pixels[offset + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255);
      pixels[offset + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      pixels[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function lakeGeometry(
  rings: readonly (readonly number[][])[],
  terrain: WaterTerrain,
  project: WaterProjector,
): { geometry: THREE.BufferGeometry; shoreMask: THREE.CanvasTexture | null } | null {
  if (rings.length === 0 || !validRing(rings[0])) return null;
  const contour = normalizedRing(rings[0], project);
  const holes = rings
    .slice(1)
    .filter(validRing)
    .map((ring) => normalizedRing(ring, project));
  if (contour.length < 3) return null;

  const shoreHeights = contour.map((point) => terrain.at(point.x, point.y));
  const sortedHeights = [...shoreHeights].sort((a, b) => a - b);
  const shorelineLevel = sortedHeights[Math.floor(sortedHeights.length / 2)] + WATER_LIFT;
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  if (faces.length === 0) return null;

  const vertices = [...contour, ...holes.flat()];
  const minX = Math.min(...contour.map((point) => point.x));
  const maxX = Math.max(...contour.map((point) => point.x));
  const minZ = Math.min(...contour.map((point) => point.y));
  const maxZ = Math.max(...contour.map((point) => point.y));
  const width = Math.max(maxX - minX, 1e-5);
  const depth = Math.max(maxZ - minZ, 1e-5);
  const uvPadding =
    Math.max(width, depth) * (SHORE_PADDING / (LAKE_TEXTURE_SIZE - SHORE_PADDING * 2));
  const paddedWidth = width + uvPadding * 2;
  const paddedDepth = depth + uvPadding * 2;
  const bounds = {
    minX: minX - uvPadding,
    minZ: minZ - uvPadding,
    width: paddedWidth,
    depth: paddedDepth,
  };
  const positions = vertices.flatMap((point) => [point.x, shorelineLevel, point.y]);
  const uvs = vertices.flatMap((point) => [
    (point.x - bounds.minX) / bounds.width,
    (point.y - bounds.minZ) / bounds.depth,
  ]);
  const indices = faces.flatMap((face) => face);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, shoreMask: createShoreMask([contour, ...holes], bounds) };
}

function riverLines(feature: WaterGeometryFeature): readonly number[][][] {
  if (feature.type === 'LineString') {
    const line = feature.coordinates as number[][];
    return validLine(line) ? [line] : [];
  }
  if (feature.type === 'MultiLineString') {
    return (feature.coordinates as number[][][]).filter(validLine);
  }
  return [];
}

function lakePolygons(
  feature: WaterGeometryFeature,
): readonly (readonly (readonly number[][])[])[] {
  if (feature.type === 'Polygon') {
    const polygon = feature.coordinates as number[][][];
    return polygon.length > 0 ? [polygon] : [];
  }
  if (feature.type === 'MultiPolygon') {
    return feature.coordinates as number[][][][];
  }
  return [];
}

function makeWaterMaterial(options: {
  deepColor: number;
  lightColor: number;
  shoreColor?: number;
  speed: number;
  isLake: boolean;
  shoreMask?: THREE.Texture | null;
  fallbackShoreMask: THREE.Texture;
  normalMap0: THREE.Texture;
  normalMap1: THREE.Texture;
  flowDirection: THREE.Vector2;
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlowSpeed: { value: options.speed },
      uIsLake: { value: options.isLake ? 1 : 0 },
      uHasShoreMask: { value: options.shoreMask ? 1 : 0 },
      uShoreMask: { value: options.shoreMask ?? options.fallbackShoreMask },
      uNormalMap0: { value: options.normalMap0 },
      uNormalMap1: { value: options.normalMap1 },
      uFlowDirection: { value: options.flowDirection },
      uDeepColor: { value: new THREE.Color(options.deepColor) },
      uLightColor: { value: new THREE.Color(options.lightColor) },
      uShoreColor: { value: new THREE.Color(options.shoreColor ?? options.deepColor) },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    toneMapped: false,
  });
}

export function createWaterGeometryLayer(
  water: WaterGeometryData,
  terrain: WaterTerrain,
  project: WaterProjector,
) {
  const group = new THREE.Group();
  group.name = 'poetry-map-water';
  group.userData.layer = 'water';

  const riverMaterials = new Map<string, THREE.ShaderMaterial>();
  const lakeMaterials: THREE.ShaderMaterial[] = [];
  const waterTextures = new Set<THREE.Texture>();
  const normalMap0 = createNormalTexture(1);
  const normalMap1 = createNormalTexture(2);
  waterTextures.add(normalMap0);
  waterTextures.add(normalMap1);
  const fallbackShoreMask = new THREE.DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    THREE.RGBAFormat,
  );
  fallbackShoreMask.needsUpdate = true;
  waterTextures.add(fallbackShoreMask);

  const getRiverMaterial = (feature: WaterGeometryFeature) => {
    const tier = riverDisplayTier(feature.name);
    const colorKey = feature.name === 'Huang' ? 'earth' : 'jade';
    const key = `${tier}:${colorKey}`;
    const existing = riverMaterials.get(key);
    if (existing) return existing;
    const material = makeWaterMaterial({
      deepColor: colorKey === 'earth' ? 0x53685f : 0x28565f,
      lightColor: colorKey === 'earth' ? 0xa4b19a : 0x89b6ab,
      speed: tier === 'main' ? 1 : tier === 'regional' ? 0.82 : 0.68,
      isLake: false,
      fallbackShoreMask,
      normalMap0,
      normalMap1,
      flowDirection: new THREE.Vector2(1, 0),
    });
    riverMaterials.set(key, material);
    return material;
  };

  for (const river of water.rivers) {
    const tier = riverDisplayTier(river.name);
    const width = RIVER_WIDTH[tier];
    for (const line of riverFeatureCenterlines(river, project)) {
      const points = orientRiverDownhill(line, terrain);
      const geometry = ribbonGeometry(points, width, terrain, WATER_LIFT);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, getRiverMaterial(river));
      mesh.name = `${river.name}-surface`;
      mesh.renderOrder = 3;
      mesh.userData.riverTier = tier;
      group.add(mesh);
    }
  }

  for (const lake of water.lakes) {
    for (const polygon of lakePolygons(lake)) {
      const built = lakeGeometry(polygon, terrain, project);
      if (!built) continue;
      if (built.shoreMask) waterTextures.add(built.shoreMask);
      const material = makeWaterMaterial({
        deepColor: 0x326772,
        lightColor: 0x9abcb4,
        shoreColor: 0x728f86,
        speed: 0.38,
        isLake: true,
        shoreMask: built.shoreMask,
        fallbackShoreMask,
        normalMap0,
        normalMap1,
        flowDirection: new THREE.Vector2(0.72, 0.69).normalize(),
      });
      lakeMaterials.push(material);
      const mesh = new THREE.Mesh(built.geometry, material);
      mesh.name = `${lake.name}-surface`;
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  }

  function update(elapsed: number, prefersReducedMotion = false) {
    const time = prefersReducedMotion ? 0 : elapsed;
    for (const material of [...riverMaterials.values(), ...lakeMaterials]) {
      material.uniforms.uTime.value = time;
    }
  }

  function dispose() {
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    riverMaterials.forEach((material) => material.dispose());
    lakeMaterials.forEach((material) => material.dispose());
    waterTextures.forEach((texture) => texture.dispose());
    group.clear();
  }

  return { group, update, dispose };
}
