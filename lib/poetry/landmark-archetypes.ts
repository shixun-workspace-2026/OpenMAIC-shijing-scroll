import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { attachFrontierBeaconFire } from './frontier-beacon';
import { attachLakePondWater } from './lake-pond-water';

export type LandmarkArchetypeId =
  | 'pavilion-tower'
  | 'temple-bell'
  | 'ferry-pier'
  | 'city-gate'
  | 'frontier-pass'
  | 'mountain-peak'
  | 'lake-pond'
  | 'stone-bridge';

export interface LandmarkArchetypeSpec {
  readonly id: LandmarkArchetypeId;
  readonly label: string;
  readonly glbUrl: string;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  readonly defaultScale: number;
  readonly defaultMaxDistance: number;
  readonly defaultFocusDistance: number;
  readonly defaultBearing: number;
  readonly defaultElevationDeg?: number;
}

export interface LandmarkPlacementConfig {
  readonly id: string;
  readonly archetype: LandmarkArchetypeId;
  readonly scale?: number;
  readonly yaw?: number;
  readonly tintHex?: number;
  readonly maxDistance?: number;
  readonly focusDistance?: number;
  readonly bearing?: number;
  readonly matchNames?: readonly string[];
}

export const LANDMARK_ARCHETYPES: Record<LandmarkArchetypeId, LandmarkArchetypeSpec> = {
  'mountain-peak': {
    id: 'mountain-peak', label: '山岳峰峦母版',
    glbUrl: '/poetry/landmarks/archetypes/mountain-peak.glb',
    footprintWidth: 1.76, footprintDepth: 1.85,
    defaultScale: .65, defaultMaxDistance: 40, defaultFocusDistance: 7.5,
    defaultBearing: -.18, defaultElevationDeg: 34,
  },
  'lake-pond': {
    id: 'lake-pond', label: '湖潭水景母版',
    glbUrl: '/poetry/landmarks/archetypes/lake-pond.glb',
    footprintWidth: 1.85, footprintDepth: 1.77,
    defaultScale: .65, defaultMaxDistance: 38, defaultFocusDistance: 7.2,
    defaultBearing: -.12, defaultElevationDeg: 50,
  },
  'temple-bell': {
    id: 'temple-bell',
    label: '寺院殿堂与钟架母版',
    glbUrl: '/poetry/landmarks/archetypes/temple-bell.glb',
    footprintWidth: 1.85,
    footprintDepth: 1.35,
    defaultScale: 0.65,
    defaultMaxDistance: 29,
    defaultFocusDistance: 7.5,
    defaultBearing: -0.48,
  },
  'pavilion-tower': {
    id: 'pavilion-tower',
    label: '楼阁 / 台阁母版',
    glbUrl: '/poetry/landmarks/archetypes/pavilion-tower.glb',
    footprintWidth: 1.55,
    footprintDepth: 1.55,
    defaultScale: 0.34,
    defaultMaxDistance: 34,
    defaultFocusDistance: 8.8,
    defaultBearing: -0.46,
  },
  'ferry-pier': {
    id: 'ferry-pier',
    label: '临水石埠渡亭母版',
    glbUrl: '/poetry/landmarks/archetypes/ferry-pier.glb',
    footprintWidth: 1.48,
    footprintDepth: 1.4,
    defaultScale: 0.31,
    defaultMaxDistance: 34,
    defaultFocusDistance: 8.2,
    defaultBearing: -0.44,
  },
  'city-gate': {
    id: 'city-gate',
    label: '古城城门楼母版',
    glbUrl: '/poetry/landmarks/archetypes/city-gate.glb',
    footprintWidth: 1.52,
    footprintDepth: 1.42,
    defaultScale: 0.34,
    defaultMaxDistance: 34,
    defaultFocusDistance: 8.8,
    defaultBearing: -0.45,
  },
  'frontier-pass': {
    id: 'frontier-pass',
    label: '边塞关隘与烽燧母版',
    glbUrl: '/poetry/landmarks/archetypes/frontier-pass.glb',
    footprintWidth: 1.56,
    footprintDepth: 0.86,
    defaultScale: 0.36,
    defaultMaxDistance: 35,
    defaultFocusDistance: 8.8,
    defaultBearing: -0.46,
  },
  'stone-bridge': {
    id: 'stone-bridge',
    label: '青石拱桥母版',
    glbUrl: '/poetry/landmarks/archetypes/stone-bridge.glb',
    footprintWidth: 1.85,
    footprintDepth: 1.28,
    defaultScale: 0.52,
    defaultMaxDistance: 32,
    defaultFocusDistance: 7.2,
    defaultBearing: -0.32,
    defaultElevationDeg: 24,
  },
};

/**
 * Explicit exclusions honored across all automated matching:
 * - `鹦鹉洲`: intentionally excluded per product constraints.
 * 黄鹤楼 uses the shared pavilion GLB; its retired dedicated model stays unused.
 */
const EXCLUDED_LANDMARK_NAMES = /^鹦鹉洲$/;

/**
 * Reusable typed landmark placement registry.
 * Add new archetypes (temple, city-gate, ferry-pier, frontier-pass) here without
 * touching map rendering code.
 */
export const LANDMARK_PLACEMENTS: readonly LandmarkPlacementConfig[] = [
  {
    id: 'fengqiao',
    archetype: 'stone-bridge',
    scale: 0.52,
    yaw: 0.12,
    matchNames: ['枫桥', '封桥'],
  },
  {
    id: 'tengwang-pavilion',
    archetype: 'pavilion-tower',
    scale: 0.35,
    yaw: -0.24,
    tintHex: 0xf7efe3,
    focusDistance: 8.8,
    bearing: -0.45,
    matchNames: ['滕王阁'],
  },
  {
    id: 'yellow-crane-tower',
    archetype: 'pavilion-tower',
    scale: 0.34,
    yaw: -0.18,
    tintHex: 0xf2e5cc,
    matchNames: ['黄鹤楼'],
  },
  {
    id: 'guanqu-tower',
    archetype: 'pavilion-tower',
    scale: 0.34,
    yaw: 0.18,
    tintHex: 0xf0dfc0,
    focusDistance: 8.8,
    bearing: -0.42,
    matchNames: ['鹳雀楼'],
  },
  {
    id: 'dongting-yueyang',
    archetype: 'pavilion-tower',
    scale: 0.35,
    yaw: -0.32,
    tintHex: 0xeaf2ed,
    focusDistance: 9.0,
    bearing: -0.48,
    matchNames: ['岳阳楼', '洞庭湖岳阳楼'],
  },
  {
    id: 'baidi-city',
    archetype: 'city-gate',
    scale: 0.65,
    yaw: 0.22,
    tintHex: 0xf2e6d3,
    focusDistance: 9.2,
    bearing: -0.4,
    matchNames: ['白帝城', '白帝'],
  },
  // Category: 临水石埠渡亭母版 (ferry-pier)
  {
    id: 'guazhou-ferry',
    archetype: 'ferry-pier',
    scale: 0.31,
    yaw: -0.35,
    tintHex: 0xf4eee4,
    focusDistance: 8.2,
    bearing: -0.44,
    matchNames: ['瓜洲渡', '瓜洲', '瓜洲古渡'],
  },
  {
    id: 'qinhuai',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['秦淮河', '秦淮', '十里秦淮'],
  },
  {
    id: 'hangzhou-xihu',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['杭州西湖', '西湖', '西子湖', '钱塘湖'],
  },
  {
    id: 'dongting-lake',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['洞庭湖', '洞庭'],
  },
  {
    id: 'jingkou-zhenjiang',
    archetype: 'city-gate',
    scale: 0.65,
    yaw: 0.14,
    tintHex: 0xf2ece0,
    focusDistance: 8.2,
    bearing: -0.42,
    matchNames: ['京口', '润州'],
  },
  {
    id: 'caishi-niuzhu',
    archetype: 'ferry-pier',
    scale: 0.3,
    yaw: -0.28,
    tintHex: 0xf0e8da,
    focusDistance: 8.2,
    bearing: -0.44,
    matchNames: ['采石矶', '牛渚'],
  },
  {
    id: 'guilin-lijiang',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['桂林漓江', '漓江'],
  },
  {
    id: 'yongzhou-xiaoshui',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['永州潇水', '潇水', '愚溪'],
  },
  {
    id: 'liuzhou-liujiang',
    archetype: 'lake-pond',
    scale: .65,
    yaw: -.12,
    matchNames: ['柳州柳江', '柳江'],
  },
  // Category: 古城城门楼母版 (city-gate)
  {
    id: 'changan-xian',
    archetype: 'city-gate',
    scale: 0.36,
    yaw: -0.22,
    tintHex: 0xf4ead8,
    focusDistance: 8.8,
    bearing: -0.45,
    matchNames: ['长安', '西安', '京兆'],
  },
  {
    id: 'luoyang',
    archetype: 'city-gate',
    scale: 0.36,
    yaw: -0.22,
    tintHex: 0xf4ead8,
    focusDistance: 8.8,
    bearing: -0.45,
    matchNames: ['洛阳', '东都', '神都', '洛城'],
  },
  {
    id: 'bianliang-kaifeng',
    archetype: 'city-gate',
    scale: 0.36,
    yaw: 0.16,
    tintHex: 0xf2e8d6,
    focusDistance: 8.8,
    bearing: -0.44,
    matchNames: ['汴梁', '汴京', '东京', '开封', '汴州'],
  },
  {
    id: 'jinling-nanjing',
    archetype: 'city-gate',
    scale: 0.35,
    yaw: -0.3,
    tintHex: 0xefe9de,
    focusDistance: 8.8,
    bearing: -0.46,
    matchNames: ['金陵', '建康', '建业', '白下', '升州', '江宁', '南京'],
  },
  {
    id: 'gusu-suzhou',
    archetype: 'city-gate',
    scale: 0.33,
    yaw: 0.24,
    tintHex: 0xecf2ee,
    focusDistance: 8.6,
    bearing: -0.44,
    matchNames: ['姑苏', '姑苏城', '吴郡', '平江', '苏州'],
  },
  {
    id: 'guangling-yangzhou',
    archetype: 'city-gate',
    scale: 0.34,
    yaw: -0.18,
    tintHex: 0xf3ede1,
    focusDistance: 8.6,
    bearing: -0.45,
    matchNames: ['广陵', '扬州', '维扬', '江都'],
  },
  {
    id: 'chengdu-caotang',
    archetype: 'city-gate',
    scale: 0.34,
    yaw: 0.2,
    tintHex: 0xf0ebe0,
    focusDistance: 8.8,
    bearing: -0.44,
    matchNames: ['成都锦官城', '锦官城', '锦城', '益州', '成都', '蜀都'],
  },
  {
    id: 'shaoxing-kuaiji',
    archetype: 'city-gate',
    scale: 0.32,
    yaw: -0.26,
    tintHex: 0xedf1ed,
    focusDistance: 8.5,
    bearing: -0.45,
    matchNames: ['会稽', '越州', '山阴', '绍兴'],
  },
  {
    id: 'jiangling-jingzhou',
    archetype: 'city-gate',
    scale: 0.33,
    yaw: 0.18,
    tintHex: 0xf1eadc,
    focusDistance: 8.6,
    bearing: -0.44,
    matchNames: ['江陵', '荆州'],
  },
  {
    id: 'xiangyang-lumen',
    archetype: 'city-gate',
    scale: 0.33,
    yaw: -0.24,
    tintHex: 0xf2ebdd,
    focusDistance: 8.6,
    bearing: -0.44,
    matchNames: ['襄阳', '襄州'],
  },
  {
    id: 'changsha-xiaoxiang',
    archetype: 'city-gate',
    scale: 0.33,
    yaw: 0.14,
    tintHex: 0xedf0ea,
    focusDistance: 8.6,
    bearing: -0.45,
    matchNames: ['潇湘长沙', '长沙', '潭州'],
  },
  {
    id: 'weicheng-xianyang',
    archetype: 'city-gate',
    scale: 0.32,
    yaw: -0.2,
    tintHex: 0xf0e4ce,
    focusDistance: 8.5,
    bearing: -0.43,
    matchNames: ['渭城', '咸阳'],
  },
  {
    id: 'youzhou-beijing',
    archetype: 'city-gate',
    scale: 0.35,
    yaw: 0.22,
    tintHex: 0xebe4d8,
    focusDistance: 8.8,
    bearing: -0.45,
    matchNames: ['幽州', '燕京', '范阳', '北京'],
  },
  {
    id: 'guangzhou-lingnan',
    archetype: 'city-gate',
    scale: 0.32,
    yaw: -0.16,
    tintHex: 0xebf2ec,
    focusDistance: 8.5,
    bearing: -0.44,
    matchNames: ['岭南广州', '广州', '番禺'],
  },
  // Category: 边塞关隘与烽燧母版 (frontier-pass, 带实时动态烽火与孤烟)
  {
    id: 'yangguan',
    archetype: 'frontier-pass',
    scale: 0.36,
    yaw: -0.28,
    tintHex: 0xf7ecd7,
    focusDistance: 8.6,
    bearing: -0.46,
    matchNames: ['阳关'],
  },
  {
    id: 'yumenguan',
    archetype: 'frontier-pass',
    scale: 0.37,
    yaw: 0.22,
    tintHex: 0xf5e8cf,
    focusDistance: 8.6,
    bearing: -0.45,
    matchNames: ['玉门关', '玉关'],
  },
  {
    id: 'shudao-jianmen',
    archetype: 'frontier-pass',
    scale: 0.36,
    yaw: -0.18,
    tintHex: 0xede6d8,
    focusDistance: 8.8,
    bearing: -0.48,
    matchNames: ['蜀道剑门关', '剑门关', '剑门', '剑阁'],
  },
  {
    id: 'liangzhou-wuwei',
    archetype: 'city-gate',
    scale: 0.65,
    yaw: 0.16,
    tintHex: 0xf6ebd4,
    focusDistance: 8.8,
    bearing: -0.44,
    matchNames: ['凉州', '武威'],
  },
  {
    id: 'juyan-frontier',
    archetype: 'frontier-pass',
    scale: 0.35,
    yaw: -0.34,
    tintHex: 0xf5e7cc,
    focusDistance: 8.6,
    bearing: -0.45,
    matchNames: ['居延塞外', '居延', '居延海'],
  },
  {
    id: 'dasanguan',
    archetype: 'frontier-pass',
    scale: 0.35,
    yaw: 0.18,
    tintHex: 0xf0e5d1,
    focusDistance: 8.6,
    bearing: -0.44,
    matchNames: ['大散关', '散关'],
  },
];

export interface ArchetypePlaceCandidate {
  readonly id?: string;
  readonly name?: string;
  readonly ancientName?: string;
  readonly category?: string;
  readonly lng?: number | null;
  readonly lat?: number | null;
  readonly preferredArchetype?: LandmarkArchetypeId | 'auto' | 'none' | string;
}

export interface ResolvedArchetypeLandmark {
  readonly id: string;
  readonly archetype: LandmarkArchetypeId;
  readonly maxDistance: number;
  readonly focusDistance: number;
  readonly bearing: number;
  readonly elevationDeg?: number;
  load(): Promise<THREE.Group>;
  seat(model: THREE.Group, x: number, z: number, heightAt: (x: number, z: number) => number): void;
}

const glbBytesCache = new Map<string, Promise<ArrayBuffer>>();

function fetchArchetypeGlbBytes(url: string): Promise<ArrayBuffer> {
  let pending = glbBytesCache.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Archetype GLB unavailable: ${url}`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        glbBytesCache.delete(url);
        throw err;
      });
    glbBytesCache.set(url, pending);
  }
  return pending;
}

function attachTerrainShadow(root: THREE.Group, width: number, depth: number): void {
  const geometry = new THREE.PlaneGeometry(width * 1.38, depth * 1.38, 8, 8);
  geometry.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      vertexShader:
        'varying vec2 localUV; void main(){ localUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:
        'varying vec2 localUV; void main(){ vec2 edge=min(localUV,1.-localUV); float a=smoothstep(0.,.26,min(edge.x,edge.y)); gl_FragColor=vec4(.22,.20,.15,a*.24); }',
    }),
  );
  shadow.name = 'terrain-contact-shadow';
  shadow.userData.terrainShadow = true;
  root.add(shadow);
}

/**
 * Load a reusable GLB archetype model (cached bytes, fresh disposable GPU instance per mount)
 * with Song-painting matte tuning and a terrain-conforming contact shadow.
 */
export async function loadGlbLandmarkArchetype(
  archetypeId: LandmarkArchetypeId,
  options?: { readonly name?: string; readonly tintHex?: number },
): Promise<THREE.Group> {
  const spec = LANDMARK_ARCHETYPES[archetypeId];
  const bytes = await fetchArchetypeGlbBytes(spec.glbUrl);
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(bytes.slice(0), '', resolve, reject);
  });

  const root = new THREE.Group();
  root.name = options?.name ?? spec.id;
  root.userData.archetypeId = archetypeId;
  root.userData.footprint = { width: spec.footprintWidth, depth: spec.footprintDepth };

  const building = gltf.scene;
  building.name = `${spec.id}-mesh`;
  building.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      // Only actual GLB surfaces hide route ink. Holes between columns remain
      // open, and later-added smoke, contact shadows and ripple effects do not mask it.
      mat.stencilWrite = true;
      mat.stencilRef = 1;
      mat.stencilFunc = THREE.AlwaysStencilFunc;
      mat.stencilFuncMask = 1;
      mat.stencilWriteMask = 1;
      mat.stencilFail = THREE.KeepStencilOp;
      mat.stencilZFail = THREE.KeepStencilOp;
      mat.stencilZPass = THREE.ReplaceStencilOp;
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.roughness = Math.max(mat.roughness, 0.86);
        mat.metalness = Math.min(mat.metalness, 0.03);
        if (options?.tintHex) {
          mat.color.multiply(new THREE.Color(options.tintHex));
        }
        if (mat.map) {
          mat.emissiveMap = mat.map;
          mat.emissive = new THREE.Color(0xffffff);
          mat.emissiveIntensity = 0.14;
          mat.userData.baseEmissiveIntensity = 0.14;
        }
        mat.needsUpdate = true;
      }
    }
  });
  root.add(building);
  if (archetypeId === 'frontier-pass') {
    attachFrontierBeaconFire(root);
  }
  if (archetypeId === 'lake-pond') {
    attachLakePondWater(root);
  }
  // Keep the bridge opening and the water beneath it clear of a ground-shadow sheet.
  if (archetypeId !== 'stone-bridge' && archetypeId !== 'lake-pond') {
    attachTerrainShadow(root, spec.footprintWidth, spec.footprintDepth);
  }
  return root;
}

/** Blend a mountain's low rock edges into the DEM without moving its geographic anchor.
 * A pond stays level: its water, fish and lotus must retain their relative heights.
 */
function seatNaturalLandmarkOnTerrain(
  model: THREE.Group, x: number, z: number,
  heightAt: (x: number, z: number) => number,
  { scale, yaw = 0 }: { readonly scale: number; readonly yaw?: number },
): void {
  const isMountain = model.userData.archetypeId === 'mountain-peak';
  const floorY = heightAt(x, z) + (isMountain ? -.018 : .012);
  model.position.set(x, floorY, z);
  model.rotation.set(0, yaw, 0);
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);
  const world = new THREE.Vector3();
  model.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    for (let part: THREE.Object3D | null = child; part && part !== model; part = part.parent) {
      if (part.userData.ignoreLabelBounds) return;
    }
    const positions = child.geometry.getAttribute('position');
    // Reseating is reversible, including meshes with GLTF axis-conversion transforms.
    const original = (child.userData.naturalPositions ??= Float32Array.from(positions.array)) as Float32Array;
    const inverse = child.matrixWorld.clone().invert();
    for (let i = 0; i < positions.count; i++) {
      world.fromArray(original, i * 3).applyMatrix4(child.matrixWorld);
      if (child.userData.terrainShadow) {
        world.y = heightAt(world.x, world.z) + .006;
      } else if (isMountain) {
        const height = Math.max(0, (world.y - floorY) / scale);
        const blend = 1 - THREE.MathUtils.smoothstep(height, 0, .45);
        world.y += (heightAt(world.x, world.z) - floorY - .008) * blend;
      }
      world.applyMatrix4(inverse);
      positions.setXYZ(i, world.x, world.y, world.z);
    }
    positions.needsUpdate = true;
    child.geometry.computeVertexNormals();
    child.geometry.computeBoundingBox();
    child.geometry.computeBoundingSphere();
  });
  model.userData.labelHeight = new THREE.Box3().setFromObject(model).max.y + .14;
}

/**
 * Seat a GLB archetype cleanly onto sloping SRTM terrain:
 * - Samples elevation across the building's footprint so the plinth sits solidly on the slope
 *   (the model's built-in recessed limestone skirt embeds cleanly into the downhill side)
 * - Conforms the contact shadow plane vertices directly to the terrain heightfield
 * - Records `model.userData.labelHeight` above the roof ridge for crisp HTML label placement
 */
export function seatGlbLandmarkOnTerrain(
  model: THREE.Group,
  x: number,
  z: number,
  heightAt: (x: number, z: number) => number,
  options: { readonly scale: number; readonly yaw?: number },
): void {
  if (model.userData.archetypeId === 'mountain-peak' || model.userData.archetypeId === 'lake-pond') {
    seatNaturalLandmarkOnTerrain(model, x, z, heightAt, options);
    return;
  }
  const { scale, yaw = 0 } = options;
  const footprint = (model.userData.footprint as { width: number; depth: number } | undefined) ?? {
    width: 1.55,
    depth: 1.55,
  };
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  const isBridge = model.userData.archetypeId === 'stone-bridge';

  const evaluateFootprint = (cx: number, cz: number) => {
    const samples: number[] = [];
    let minSupport = Infinity;
    let maxSupport = -Infinity;
    let sumSupport = 0;
    for (let ix = -4; ix <= 4; ix++) {
      for (let iz = -4; iz <= 4; iz++) {
        const lx = (ix / 8) * footprint.width * scale;
        const lz = (iz / 8) * footprint.depth * scale;
        const wx = cx + lx * cos + lz * sin;
        const wz = cz - lx * sin + lz * cos;
        // A bridge rests on its two abutments; river-bed relief under the arch is not a support.
        if (isBridge && Math.abs(ix) < 3) continue;
        const h = heightAt(wx, wz);
        samples.push(h);
        if (h < minSupport) minSupport = h;
        if (h > maxSupport) maxSupport = h;
        sumSupport += h;
      }
    }
    const centerH = heightAt(cx, cz);
    const avgSupport = samples.length > 0 ? sumSupport / samples.length : centerH;
    samples.sort((a, b) => a - b);
    const medianSupport = samples.length > 0 ? samples[Math.floor(samples.length * 0.5)] : centerH;
    if (!Number.isFinite(minSupport)) minSupport = centerH;
    if (!Number.isFinite(maxSupport)) maxSupport = centerH;
    const floorY = isBridge
      ? avgSupport * 0.55 + maxSupport * 0.45 + 0.005
      : centerH * 0.55 + medianSupport * 0.45 + 0.004;
    const intrusion = Math.max(0, maxSupport - floorY);
    return { minSupport, maxSupport, floorY, intrusion };
  };

  let seatX = x;
  let seatZ = z;
  let support = evaluateFootprint(x, z);

  // If a sharp neighboring mountain spike (e.g. Lushan beside Xunyang) pokes into the wall/roof
  // (`intrusion > 0.09`), step slightly onto the nearest flatter riverbank/plain pad within 0.32 units
  // while leaving flat & gently sloped sites completely unmoved.
  if (!isBridge && support.intrusion > 0.09) {
    let bestScore =
      support.intrusion * 4.5 + Math.max(0, support.floorY - support.minSupport) * 0.4;
    let bestX = x;
    let bestZ = z;
    let bestSupport = support;
    for (const radius of [0.1, 0.2, 0.32]) {
      for (let i = 0; i < 12; i++) {
        const theta = (i / 12) * Math.PI * 2;
        const cx = x + Math.cos(theta) * radius;
        const cz = z + Math.sin(theta) * radius;
        const cand = evaluateFootprint(cx, cz);
        const score =
          cand.intrusion * 4.5 +
          Math.max(0, cand.floorY - cand.minSupport) * 0.4 +
          radius * 0.35;
        if (score < bestScore && cand.intrusion < support.intrusion - 0.03) {
          bestScore = score;
          bestX = cx;
          bestZ = cz;
          bestSupport = cand;
        }
      }
    }
    seatX = bestX;
    seatZ = bestZ;
    support = bestSupport;
  }

  const { minSupport, floorY } = support;
  model.position.set(seatX, floorY, seatZ);
  model.rotation.set(0, yaw, 0);
  model.scale.setScalar(scale);

  // Adaptively extend the recessed stone foundation skirt so its bottom always penetrates
  // below the lowest corner of the footprint (`minSupport - 0.12`), preventing any air gap on cliffs.
  if (!isBridge) {
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.name !== 'SlopeStoneSkirt') return;
      if (!child.userData.origSkirtBounds) {
        child.geometry.computeBoundingBox();
        const bb = child.geometry.boundingBox;
        if (!bb) return;
        child.userData.origSkirtBounds = {
          minY: bb.min.y,
          maxY: bb.max.y,
          scaleY: child.scale.y,
          posY: child.position.y,
        };
      }
      const orig = child.userData.origSkirtBounds as {
        minY: number;
        maxY: number;
        scaleY: number;
        posY: number;
      };
      const origHeight = Math.max(0.01, orig.maxY - orig.minY);
      const targetBottomLocal = Math.min(orig.minY, (minSupport - 0.12 - floorY) / scale);
      const neededHeight = Math.max(origHeight, orig.maxY - targetBottomLocal);
      const sy = neededHeight / origHeight;
      child.scale.y = orig.scaleY * sy;
      child.position.y = orig.posY + orig.maxY * (1 - sy);
    });
  }

  // Conform soft ground shadow directly onto the terrain slope beneath the building
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.userData.terrainShadow) return;
    const positions = child.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const lx = positions.getX(i) * scale;
      const lz = positions.getZ(i) * scale;
      const wx = seatX + lx * cos + lz * sin;
      const wz = seatZ - lx * sin + lz * cos;
      const h = heightAt(wx, wz);
      positions.setY(i, (h + 0.006 - floorY) / scale);
    }
    positions.needsUpdate = true;
    child.geometry.computeVertexNormals();
    child.geometry.computeBoundingSphere();
  });

  model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const child of model.children) {
    if (child.userData.ignoreLabelBounds) continue;
    box.expandByObject(child);
  }
  if (box.isEmpty()) box.setFromObject(model);
  model.userData.labelHeight = box.max.y + 0.14;
}

/**
 * Resolve a reusable typed 3D landmark placement for any map place, honoring all exclusions.
 */
export function resolveArchetypeLandmarkForPlace(
  place: ArchetypePlaceCandidate | null | undefined,
): ResolvedArchetypeLandmark | null {
  if (!place || place.lng == null || place.lat == null) return null;
  const rawName = (place.ancientName ?? place.name ?? '').replace(/^\d+\.\s*/, '').trim();
  if (EXCLUDED_LANDMARK_NAMES.test(rawName)) {
    return null;
  }

  // 0. Explicit archetype choice configured on admin-created custom landmarks
  if (place.preferredArchetype === 'none') {
    return null;
  }
  if (
    place.preferredArchetype &&
    place.preferredArchetype !== 'auto' &&
    Object.prototype.hasOwnProperty.call(LANDMARK_ARCHETYPES, place.preferredArchetype)
  ) {
    const archetype = place.preferredArchetype as LandmarkArchetypeId;
    const spec = LANDMARK_ARCHETYPES[archetype];
    const id = place.id || `${archetype}-${rawName || 'custom'}`;
    const defaultYaw =
      archetype === 'stone-bridge'
        ? 0.12
        : archetype === 'city-gate'
          ? -0.2
          : archetype === 'lake-pond'
            ? -0.12
            : archetype === 'pavilion-tower' || archetype === 'mountain-peak'
              ? -0.18
              : -0.22;
    return {
      id,
      archetype,
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      elevationDeg: spec.defaultElevationDeg,
      load: () => loadGlbLandmarkArchetype(archetype, { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, {
          scale: spec.defaultScale,
          yaw: defaultYaw,
        }),
    };
  }

  // 1. Exact registry match by place ID or configured canonical names
  const placement = LANDMARK_PLACEMENTS.find(
    (item) =>
      (place.id && item.id === place.id) ||
      (rawName && item.matchNames?.some((n) => n === rawName)),
  );
  if (placement) {
    const spec = LANDMARK_ARCHETYPES[placement.archetype];
    const scale = placement.scale ?? spec.defaultScale;
    const yaw = placement.yaw ?? 0;
    return {
      id: placement.id,
      archetype: placement.archetype,
      maxDistance: placement.maxDistance ?? spec.defaultMaxDistance,
      focusDistance: placement.focusDistance ?? spec.defaultFocusDistance,
      bearing: placement.bearing ?? spec.defaultBearing,
      elevationDeg: spec.defaultElevationDeg,
      load: () =>
        loadGlbLandmarkArchetype(placement.archetype, {
          name: placement.id,
          tintHex: placement.tintHex,
        }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale, yaw }),
    };
  }

  // Water symbols complement the geographic water geometry; actual piers retain their own models.
  if (rawName && /[江河溪水湖潭池泊淀]$/.test(rawName) && place.category !== 'mountain' && place.category !== 'city' && place.category !== 'frontier') {
    const spec = LANDMARK_ARCHETYPES['lake-pond'];
    const id = place.id || `lake-pond-${rawName}`;
    return { id, archetype: 'lake-pond', maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance, bearing: spec.defaultBearing, elevationDeg: spec.defaultElevationDeg,
      load: () => loadGlbLandmarkArchetype('lake-pond', { name: id }),
      seat: (model, x, z, heightAt) => seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -.12 }) };
  }
  if (rawName && (place.category === 'mountain' || /[山峰岭峡]$|^赤壁$/.test(rawName)) &&
    !/(?:剑外|蓟北)$/.test(rawName) && place.category !== 'city') {
    const spec = LANDMARK_ARCHETYPES['mountain-peak'];
    const id = place.id || `mountain-peak-${rawName}`;
    return { id, archetype: 'mountain-peak', maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance, bearing: spec.defaultBearing, elevationDeg: spec.defaultElevationDeg,
      load: () => loadGlbLandmarkArchetype('mountain-peak', { name: id }),
      seat: (model, x, z, heightAt) => seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -.18 }) };
  }

  // 2. Reusable fallback for any other poem-discovered pavilion / tower / terrace (`楼 / 阁 / 台`)
  // A bridge is a physical site, not a city whose description happens to mention a bridge.
  if (rawName && /桥(?:遗址)?$/.test(rawName) && rawName.length <= 16 &&
    (place.category !== 'city' || /^(?:二十四桥|朱雀桥|灞桥|万里桥|咸阳桥|天津桥)$/.test(rawName)) &&
    place.category !== 'mountain' && place.category !== 'frontier') {
    const spec = LANDMARK_ARCHETYPES['stone-bridge'];
    const id = place.id || `stone-bridge-${rawName}`;
    return {
      id, archetype: 'stone-bridge', maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance, bearing: spec.defaultBearing,
      elevationDeg: spec.defaultElevationDeg,
      load: () => loadGlbLandmarkArchetype('stone-bridge', { name: id }),
      seat: (model, x, z, heightAt) => seatGlbLandmarkOnTerrain(model, x, z, heightAt,
        { scale: spec.defaultScale, yaw: 0.12 }),
    };
  }

  if (
    rawName &&
    (/[楼阁台]$|^(?:兰亭|醉翁亭)$/.test(rawName)) &&
    place.category !== 'city' &&
    place.category !== 'mountain' &&
    place.category !== 'frontier'
  ) {
    const spec = LANDMARK_ARCHETYPES['pavilion-tower'];
    const id = place.id || `pavilion-${rawName}`;
    return {
      id,
      archetype: 'pavilion-tower',
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      load: () => loadGlbLandmarkArchetype('pavilion-tower', { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -0.18 }),
    };
  }

  // 2b. Reusable fallback for temples, monasteries, shrines, and pagodas (`寺 / 庙 / 庵 / 观 / 祠 / 塔 / 禅院`)
  if (
    rawName &&
    (/[寺庙庵观祠塔]$|禅院$/.test(rawName)) &&
    place.category !== 'city' &&
    place.category !== 'mountain' &&
    place.category !== 'frontier'
  ) {
    const spec = LANDMARK_ARCHETYPES['temple-bell'];
    const id = place.id || `temple-bell-${rawName}`;
    return {
      id,
      archetype: 'temple-bell',
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      elevationDeg: spec.defaultElevationDeg,
      load: () => loadGlbLandmarkArchetype('temple-bell', { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -0.18 }),
    };
  }

  // 3. Reusable fallback for any other poem-discovered waterside pavilion / ferry (`亭 / 渡 / 津 / 浦`)
  if (
    rawName &&
    /[亭渡津浦]$/.test(rawName) &&
    place.category !== 'mountain' &&
    place.category !== 'frontier'
  ) {
    const spec = LANDMARK_ARCHETYPES['ferry-pier'];
    const id = place.id || `ferry-pier-${rawName}`;
    return {
      id,
      archetype: 'ferry-pier',
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      load: () => loadGlbLandmarkArchetype('ferry-pier', { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -0.22 }),
    };
  }

  // 4. Reusable fallback for any other poem/search frontier pass (`category === 'frontier'` or `关 / 塞 / 隘`)
  if (rawName && (place.category === 'frontier' || /[关塞隘]$/.test(rawName))) {
    const spec = LANDMARK_ARCHETYPES['frontier-pass'];
    const id = place.id || `frontier-pass-${rawName}`;
    return {
      id,
      archetype: 'frontier-pass',
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      load: () => loadGlbLandmarkArchetype('frontier-pass', { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -0.22 }),
    };
  }

  // 5. Reusable fallback for any other poem/search ancient city (`category === 'city'` or walled `城`)
  if (rawName && (place.category === 'city' || /城$/.test(rawName))) {
    const spec = LANDMARK_ARCHETYPES['city-gate'];
    const id = place.id || `city-gate-${rawName}`;
    return {
      id,
      archetype: 'city-gate',
      maxDistance: spec.defaultMaxDistance,
      focusDistance: spec.defaultFocusDistance,
      bearing: spec.defaultBearing,
      load: () => loadGlbLandmarkArchetype('city-gate', { name: id }),
      seat: (model, x, z, heightAt) =>
        seatGlbLandmarkOnTerrain(model, x, z, heightAt, { scale: spec.defaultScale, yaw: -0.2 }),
    };
  }

  return null;
}
