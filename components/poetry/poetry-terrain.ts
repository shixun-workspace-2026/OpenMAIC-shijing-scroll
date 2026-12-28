import { POETRY_REGIONS_3D as POETRY_REGIONS } from '@/lib/poetry/poetry-regions-3d';
import * as THREE from 'three';
import {
  TERRAIN_COLS as COLS,
  TERRAIN_ROWS as ROWS,
  TERRAIN_WIDTH as WIDTH,
  TERRAIN_DEPTH as DEPTH,
  type Terrain,
  type TerrainContext,
  CONTEXT_UV_ORIGIN,
  CONTEXT_UV_SCALE,
} from '@/lib/poetry/terrain-height';
import type { ProvinceTintSpec } from '@/lib/poetry/map-palette';
import type { PoetryMapLayer } from '@/lib/poetry/map-exploration';
import { projectChina } from './china-scroll-map';

export interface ChinaGeoJson {
  readonly features: readonly {
    readonly properties: {
      readonly name?: string;
      readonly center?: readonly [number, number] | null;
      readonly adcode?: number | string;
    };
    readonly geometry: {
      readonly type: 'Polygon' | 'MultiPolygon';
      readonly coordinates: number[][][] | number[][][][];
    };
  }[];
}

interface WaterFeature {
  readonly name: string;
  readonly type: 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
  readonly coordinates: number[][] | number[][][] | number[][][][];
}
export interface ChinaWaterJson {
  readonly rivers: readonly WaterFeature[];
  readonly lakes: readonly WaterFeature[];
}

const ROOT = '/poetry/geo/terrain';

function pathFor(lines: number[][][], closed: boolean) {
  const path = new Path2D();
  for (const points of lines) {
    points.forEach(([lng, lat], i) => {
      const [x, y] = projectChina(lng, lat);
      if (i === 0) path.moveTo(x - 42, y - 34);
      else path.lineTo(x - 42, y - 34);
    });
    if (closed) path.closePath();
  }
  return path;
}

// Paint the linework in map coordinates once. Sampling this layer in the ground
// shader drapes every river bend and boundary over exactly the same triangles.
function makeAtlas(geo: ChinaGeoJson) {
  const canvas = document.createElement('canvas');
  canvas.width = 3072;
  canvas.height = 2304;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / 916, canvas.height / 692);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const provinces = geo.features
    .filter((f) => f.properties.name)
    .map((f) => {
      const polygons =
        f.geometry.type === 'Polygon'
          ? [f.geometry.coordinates as number[][][]]
          : (f.geometry.coordinates as number[][][][]);
      return { name: f.properties.name!, path: pathFor(polygons.flat(), true) };
    });
  const ids = document.createElement('canvas');
  ids.width = 2048;
  ids.height = 1536;
  const idCtx = ids.getContext('2d')!;
  idCtx.scale(ids.width / 916, ids.height / 692);
  provinces.forEach(({ path }, i) => {
    idCtx.fillStyle = `rgb(${i + 1},0,0)`;
    idCtx.fill(path, 'evenodd');
  });
  // Downsample province IDs once into a compact 1024x768 Uint8Array for O(1) hover/click lookup
  const lookupW = 1024;
  const lookupH = 768;
  const idPixels = idCtx.getImageData(0, 0, ids.width, ids.height).data;
  const idGrid = new Uint8Array(lookupW * lookupH);
  for (let y = 0; y < lookupH; y++) {
    const srcRow = y * 2 * ids.width;
    const dstRow = y * lookupW;
    for (let x = 0; x < lookupW; x++) {
      idGrid[dstRow + x] = idPixels[(srcRow + x * 2) * 4];
    }
  }
  const idMap = new THREE.CanvasTexture(ids);
  idMap.generateMipmaps = false;
  idMap.magFilter = idMap.minFilter = THREE.NearestFilter;
  const ink = new THREE.CanvasTexture(canvas);
  const regionCanvas = document.createElement('canvas');
  regionCanvas.width = 1024;
  regionCanvas.height = 768;
  const regionCtx = regionCanvas.getContext('2d')!;
  regionCtx.scale(regionCanvas.width / 916, regionCanvas.height / 692);
  const regions = new THREE.CanvasTexture(regionCanvas);
  const regionPaths = POETRY_REGIONS.map((region) => ({
    region,
    path: pathFor([region.outline.map((point) => [...point])], true),
  }));
  let lastRegionKey = '__uninitialized__';
  function drawRegions(layer: PoetryMapLayer | undefined, selected: string | null | undefined) {
    const key = `${layer ?? ''}|${selected ?? ''}`;
    if (key === lastRegionKey) return;
    lastRegionKey = key;
    regionCtx.clearRect(0, 0, 916, 692);
    if (layer === 'regions') {
      for (const { region, path } of regionPaths) {
        regionCtx.fillStyle = region.color;
        regionCtx.globalAlpha = !selected ? 0.28 : selected === region.id ? 0.38 : 0.1;
        regionCtx.fill(path);
        if (selected === region.id) {
          regionCtx.globalAlpha = 0.75;
          regionCtx.strokeStyle = region.color;
          regionCtx.lineWidth = 0.7;
          regionCtx.stroke(path);
        }
      }
    }
    regionCtx.globalAlpha = 1;
    regions.needsUpdate = true;
  }
  const palette = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1);
  let selectedProvince: string | null = null;
  function draw() {
    ctx.clearRect(0, 0, 916, 692);
    for (const [color, width] of [
      ['rgba(255,249,232,.67)', 1.65],
      ['rgba(104,73,53,.56)', 0.56],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      for (const { path } of provinces) ctx.stroke(path);
    }
    const selected = provinces.find((province) => province.name === selectedProvince);
    if (selected) {
      ctx.strokeStyle = '#285a46';
      ctx.lineWidth = 1.35;
      ctx.stroke(selected.path);
    }
    ink.needsUpdate = true;
  }
  function selectProvince(value: string | null) {
    selectedProvince = value;
    draw();
  }
  function tint(
    colors: Readonly<Record<string, ProvinceTintSpec>> | undefined,
    ambient: string,
    hover: string | null,
  ) {
    const data = palette.image.data;
    const color = new THREE.Color();
    provinces.forEach(({ name }, i) => {
      const spec = colors?.[name];
      color.set(name === hover ? '#9cbdaa' : (spec?.fill ?? ambient)).convertLinearToSRGB();
      data.set(
        [
          color.r * 255,
          color.g * 255,
          color.b * 255,
          name === hover ? 135 : spec?.isFocus ? 122 : spec ? 79 : 39,
        ],
        (i + 1) * 4,
      );
    });
    palette.needsUpdate = true;
  }
  function provinceAt(x: number, z: number) {
    const gx = Math.floor((x / WIDTH + 0.5) * lookupW);
    const gy = Math.floor((z / DEPTH + 0.5) * lookupH);
    if (gx < 0 || gx >= lookupW || gy < 0 || gy >= lookupH) return null;
    const id = idGrid[gy * lookupW + gx];
    return id > 0 ? (provinces[id - 1]?.name ?? null) : null;
  }
  const provinceIds = new Map(provinces.map(({ name }, i) => [name, i + 1]));
  return { idMap, ink, palette, regions, drawRegions, draw, tint, provinceAt, selectProvince,
    provinceId: (name: string | null) => name ? provinceIds.get(name) ?? 0 : 0 };
}

// All image layers are authored in sRGB. Blend in that space, with subtle
// real-time facet lighting over the precomputed multi-scale hillshade.
const vertexShader = `
varying vec2 localUV;
varying float light;
void main() {
  localUV = uv;
  light = dot(normal, normalize(vec3(-0.65, 0.52, 0.62))) - 0.60;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const fragmentShader = `
varying vec2 localUV;
varying float light;
uniform vec2 origin;
uniform sampler2D overview, detail, ids, ink, palette, regions;
uniform sampler2D surroundings;
uniform vec2 contextOrigin, contextScale;
uniform float blend;
uniform float hoveredProvinceId, provinceHoverOpacity;
void main() {
  vec2 uv = origin + localUV / vec2(8., 6.);
  vec3 base = mix(texture2D(overview, uv).rgb, texture2D(detail, localUV).rgb, blend);
  vec2 edge = min(uv, 1. - uv);
  float inner = smoothstep(0., 0.025, min(edge.x, edge.y));
  vec2 contextUV = vec2(contextOrigin.x, 1. - contextOrigin.y) + uv * contextScale;
  base = mix(texture2D(surroundings, contextUV).rgb, base, inner);
  float id = floor(texture2D(ids, uv).r * 255. + 0.5);
  vec4 wash = texture2D(palette, vec2((id + 0.5)/256., 0.5));
  vec4 line = texture2D(ink, uv);
  vec3 color = base * (1. + clamp(light, -0.75, 0.35) * 0.16);
  color *= mix(vec3(1.), wash.rgb, wash.a);
  vec4 region = texture2D(regions, uv);
  if (id > 0.5) color *= mix(vec3(1.), region.rgb, region.a);
  color = mix(color, line.rgb, line.a);
  // Hover stays in the terrain shader, underneath all landmark and route symbols.
  if (provinceHoverOpacity > 0.001 && hoveredProvinceId > 0.5 && abs(id - hoveredProvinceId) < 0.5) {
    vec2 stepUV = vec2(1.5 / 2048., 1.5 / 1536.);
    float a = floor(texture2D(ids, uv + vec2(stepUV.x, 0.)).r * 255. + 0.5);
    float b = floor(texture2D(ids, uv - vec2(stepUV.x, 0.)).r * 255. + 0.5);
    float c = floor(texture2D(ids, uv + vec2(0., stepUV.y)).r * 255. + 0.5);
    float d = floor(texture2D(ids, uv - vec2(0., stepUV.y)).r * 255. + 0.5);
    float edge = step(0.5, max(max(abs(a - id), abs(b - id)), max(abs(c - id), abs(d - id))));
    color = mix(color, vec3(0.38, 0.60, 0.49), 0.10 * provinceHoverOpacity);
    color = mix(color, vec3(0.18, 0.36, 0.28), edge * 0.72 * provinceHoverOpacity);
  }
  gl_FragColor = vec4(color, 1.);
}`;

export function createTerrainLayer(
  geo: ChinaGeoJson,
  terrain: Terrain,
  overview: THREE.Texture,
  surroundings: THREE.Texture,
  context: TerrainContext,
) {
  const atlas = makeAtlas(geo);
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  let disposed = false;
  const hoveredProvinceId = { value: 0 };
  const provinceHoverOpacity = { value: 0 };
  let hoverTarget = 0;
  let hoverReducedMotion = false;
  let hoverUpdatedAt = performance.now();
  function hoverProvince(name: string | null, reducedMotion = false) {
    const id = atlas.provinceId(name);
    if (id && id !== hoveredProvinceId.value) provinceHoverOpacity.value = 0;
    if (id) hoveredProvinceId.value = id;
    hoverTarget = id ? 1 : 0;
    hoverReducedMotion = reducedMotion;
    if (reducedMotion) provinceHoverOpacity.value = hoverTarget;
  }
  const contextGeometry = new THREE.PlaneGeometry(context.width, context.depth, 256, 256);
  const contextPosition = contextGeometry.getAttribute('position');
  for (let i = 0; i < context.heights.length; i++) contextPosition.setZ(i, context.heights[i]);
  contextGeometry.computeVertexNormals();
  const contextMaterial = new THREE.ShaderMaterial({
    uniforms: {
      surroundings: { value: surroundings },
      contextOrigin: { value: new THREE.Vector2(...CONTEXT_UV_ORIGIN) },
      contextScale: { value: new THREE.Vector2(...CONTEXT_UV_SCALE) },
    },
    vertexShader,
    fragmentShader: `varying vec2 localUV; varying float light; uniform sampler2D surroundings;
      uniform vec2 contextOrigin, contextScale;
      void main() {
        vec2 atlasUV = (localUV - vec2(contextOrigin.x, 1. - contextOrigin.y)) / contextScale;
        if (all(greaterThanEqual(atlasUV, vec2(0.))) && all(lessThanEqual(atlasUV, vec2(1.)))) discard;
        vec3 color = texture2D(surroundings, localUV).rgb;
        gl_FragColor = vec4(color * (1. + clamp(light, -0.75, 0.35) * 0.16), 1.); }`,
  });
  const contextMesh = new THREE.Mesh(contextGeometry, contextMaterial);
  contextMesh.rotation.x = -Math.PI / 2;
  contextMesh.position.set(context.centerX, -0.035, context.centerZ);
  group.add(contextMesh);
  const tiles = terrain.patches.map(({ col, row, segments, heights }) => {
    const geometry = new THREE.PlaneGeometry(WIDTH / COLS, DEPTH / ROWS, segments, segments);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < heights.length; i++) {
      const x = ((col + 0.5) / COLS - 0.5) * WIDTH + position.getX(i);
      const z = ((row + 0.5) / ROWS - 0.5) * DEPTH - position.getY(i);
      const edge = Math.min(0.5 - Math.abs(x / WIDTH), 0.5 - Math.abs(z / DEPTH));
      const inner = THREE.MathUtils.smoothstep(edge, 0, 0.025);
      position.setZ(i, THREE.MathUtils.lerp(context.at(x, z), heights[i], inner));
    }
    geometry.computeVertexNormals();
    const uniforms = {
      overview: { value: overview },
      detail: { value: overview },
      blend: { value: 0 },
      origin: { value: new THREE.Vector2(col / COLS, 1 - (row + 1) / ROWS) },
      ids: { value: atlas.idMap },
      ink: { value: atlas.ink },
      palette: { value: atlas.palette },
      regions: { value: atlas.regions },
      hoveredProvinceId,
      provinceHoverOpacity,
      surroundings: { value: surroundings },
      contextOrigin: { value: new THREE.Vector2(...CONTEXT_UV_ORIGIN) },
      contextScale: { value: new THREE.Vector2(...CONTEXT_UV_SCALE) },
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(((col + 0.5) / COLS - 0.5) * WIDTH, 0, ((row + 0.5) / ROWS - 0.5) * DEPTH);
    group.add(mesh);
    return { mesh, uniforms, col, row, heights, requested: false, retryAt: 0 };
  });
  function refreshHeights() {
    for (const tile of tiles) {
      const patch = terrain.patches[tile.row * COLS + tile.col];
      if (tile.heights === patch.heights) continue;
      tile.heights = patch.heights;
      const position = tile.mesh.geometry.getAttribute('position');
      for (let i = 0; i < patch.heights.length; i++) {
        const x = ((tile.col + .5) / COLS - .5) * WIDTH + position.getX(i);
        const z = ((tile.row + .5) / ROWS - .5) * DEPTH - position.getY(i);
        const edge = Math.min(.5 - Math.abs(x / WIDTH), .5 - Math.abs(z / DEPTH));
        const inner = THREE.MathUtils.smoothstep(edge, 0, .025);
        position.setZ(i, THREE.MathUtils.lerp(context.at(x, z), patch.heights[i], inner));
      }
      position.needsUpdate = true;
      tile.mesh.geometry.computeVertexNormals();
      tile.mesh.geometry.computeBoundingSphere();
    }
  }
  group.updateMatrixWorld();
  function update(camera: THREE.PerspectiveCamera, distance: number) {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - hoverUpdatedAt) / 1000));
    hoverUpdatedAt = now;
    provinceHoverOpacity.value = hoverReducedMotion ? hoverTarget :
      THREE.MathUtils.lerp(provinceHoverOpacity.value, hoverTarget, 1 - Math.exp(-dt / 0.06));
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const tile of tiles) {
      const { mesh, uniforms, col, row } = tile;
      if (!frustum.intersectsObject(mesh)) continue;
      if (distance < 39 && !tile.requested && performance.now() >= tile.retryAt) {
        tile.requested = true;
        loader.load(
          `${ROOT}/${col}-${row}.webp`,
          (texture) => {
            if (disposed) {
              texture.dispose();
              return;
            }
            texture.anisotropy = 4;
            uniforms.detail.value = texture;
          },
          undefined,
          () => {
            tile.requested = false;
            tile.retryAt = performance.now() + 10_000;
          },
        );
      }
      if (uniforms.detail.value !== overview) {
        uniforms.blend.value = THREE.MathUtils.smoothstep(40 - distance, 0, 12);
      }
    }
  }
  // Fast analytical ray-heightfield intersection (~0.01ms vs ~500ms brute-force triangle raycast)
  function intersectTerrain(raycaster: THREE.Raycaster): THREE.Vector3 | null {
    const { origin, direction } = raycaster.ray;
    if (direction.y >= -1e-4) return null;
    let tMin = origin.y > 4.6 ? (4.6 - origin.y) / direction.y : 0;
    let tMax = (-0.25 - origin.y) / direction.y;
    if (tMax <= 0 || tMin >= tMax) return null;

    const halfW = WIDTH / 2;
    const halfD = DEPTH / 2;
    if (Math.abs(direction.x) > 1e-6) {
      const tx1 = (-halfW - origin.x) / direction.x;
      const tx2 = (halfW - origin.x) / direction.x;
      tMin = Math.max(tMin, Math.min(tx1, tx2));
      tMax = Math.min(tMax, Math.max(tx1, tx2));
    } else if (Math.abs(origin.x) > halfW) {
      return null;
    }
    if (Math.abs(direction.z) > 1e-6) {
      const tz1 = (-halfD - origin.z) / direction.z;
      const tz2 = (halfD - origin.z) / direction.z;
      tMin = Math.max(tMin, Math.min(tz1, tz2));
      tMax = Math.min(tMax, Math.max(tz1, tz2));
    } else if (Math.abs(origin.z) > halfD) {
      return null;
    }
    if (tMax < tMin) return null;

    const STEPS = 36;
    const dt = (tMax - tMin) / STEPS;
    let prevT = tMin;
    for (let i = 0; i <= STEPS; i++) {
      const t = tMin + i * dt;
      const x = origin.x + direction.x * t;
      const y = origin.y + direction.y * t;
      const z = origin.z + direction.z * t;
      if (y <= terrain.at(x, z)) {
        let lo = i === 0 ? t : prevT;
        let hi = t;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) * 0.5;
          const mx = origin.x + direction.x * mid;
          const my = origin.y + direction.y * mid;
          const mz = origin.z + direction.z * mid;
          if (my <= terrain.at(mx, mz)) hi = mid;
          else lo = mid;
        }
        const hitT = (lo + hi) * 0.5;
        return new THREE.Vector3(
          origin.x + direction.x * hitT,
          origin.y + direction.y * hitT,
          origin.z + direction.z * hitT,
        );
      }
      prevT = t;
    }
    return null;
  }
  function pick(raycaster: THREE.Raycaster) {
    const hit = intersectTerrain(raycaster);
    return hit ? atlas.provinceAt(hit.x, hit.z) : null;
  }
  function pickPoint(raycaster: THREE.Raycaster) {
    const hit = intersectTerrain(raycaster);
    return hit && atlas.provinceAt(hit.x, hit.z) ? hit : null;
  }
  function dispose() {
    disposed = true;
    for (const { uniforms } of tiles) {
      if (uniforms.detail.value !== overview) uniforms.detail.value.dispose();
    }
    atlas.idMap.dispose();
    atlas.palette.dispose();
    atlas.ink.dispose();
    atlas.regions.dispose();
  }
  return {
    group,
    refreshHeights,
    update,
    pick,
    pickPoint,
    drawRegions: atlas.drawRegions,
    draw: atlas.draw,
    selectProvince: atlas.selectProvince,
    hoverProvince,
    tint: atlas.tint,
    dispose,
  };
}
