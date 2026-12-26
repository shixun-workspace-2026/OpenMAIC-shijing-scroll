import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { skiffRenderScale } from './skiff-placement';
import {
  TRAVELER_ATLAS,
  TRAVELER_DIRECTIONS,
  travelerDirection,
  type TravelerDirection,
} from './traveler-motion';

export type SkiffMotionMode = 'boat' | 'boat-fast' | 'boat-slow' | 'boat-idle';

export const SONG_SKIFF_GLB_URL = '/poetry/characters/traveler/scholar-boat-3d.glb';

export interface SongSkiffUpdateParams {
  readonly dt: number;
  readonly elapsed: number;
  readonly mode: SkiffMotionMode;
  readonly position: THREE.Vector3;
  readonly yaw: number;
  readonly cameraPosition: THREE.Vector3;
  readonly cameraDistance: number;
  readonly maxScale?: number;
  readonly reducedMotion?: boolean;
}

export interface SongSkiffController {
  readonly group: THREE.Group;
  readonly hitMesh: THREE.Mesh;
  update(params: SongSkiffUpdateParams): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

let cachedGlbBytesPromise: Promise<ArrayBuffer> | null = null;

function loadSkiffGlbBytes(): Promise<ArrayBuffer> {
  if (!cachedGlbBytesPromise) {
    cachedGlbBytesPromise = fetch(`${SONG_SKIFF_GLB_URL}?v=3`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load ${SONG_SKIFF_GLB_URL}`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        cachedGlbBytesPromise = null;
        throw err;
      });
  }
  return cachedGlbBytesPromise;
}

/**
 * Create a hybrid 3D-skiff + 2.5D-standee traveler:
 * - True 3D hand-painted empty Song bamboo-canopy skiff (`scholar-boat-3d.glb`) gliding smoothly
 *   along the river with 360-degree continuous yaw, water buoyancy, and subtle trailing V-wake.
 * - Crisp 2.5D hand-painted standing scholar (`scholar-25d-v2.webp`) standing upright on the bow
 *   deck so the scholar's face, celadon robe, and red ribbon stay clearly readable even under the
 *   map's 65-degree top-down camera pitch, matching the land-walking scholar seamlessly.
 */
export function createSongSkiffModel(): SongSkiffController {
  const group = new THREE.Group();
  group.name = 'song-skiff-traveler';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const loadedResources: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  } = {
    geometries: [],
    materials: [],
    textures: [],
  };
  let disposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- 1. Subtle water contact shadow + animated trailing V-wake (flush with river) ---
  const waterBaseGroup = new THREE.Group();
  waterBaseGroup.name = 'skiff-water-base';
  group.add(waterBaseGroup);

  const shadowMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(vec2(p.x * 1.16, p.y * 0.96));
          float softShadow = smoothstep(1.0, 0.16, d) * 0.36;
          gl_FragColor = vec4(0.09, 0.18, 0.21, softShadow);
        }
      `,
    }),
  );
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(0.46, 1.24));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0.008, 0);
  shadowMesh.renderOrder = 1;
  waterBaseGroup.add(shadowMesh);

  // Delicate Song-celadon & ivory V-shaped wake trailing aft (-Z) when moving
  const wakeUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
  };
  const wakeMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: wakeUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uStrength;
        varying vec2 vUv;
        void main() {
          float distFromStern = 1.0 - vUv.y;
          float spread = 0.08 + distFromStern * 0.34;
          float dx = abs(vUv.x - 0.5);
          float arm = exp(-pow((dx - spread) / (0.045 + distFromStern * 0.055), 2.0));
          float wash = exp(-pow(dx / (0.085 + distFromStern * 0.12), 2.0)) * 0.32;
          float ripple = 0.68 + 0.32 * sin(distFromStern * 24.0 - uTime * 7.2);
          float fadeHead = smoothstep(0.0, 0.10, distFromStern);
          float fadeTail = smoothstep(1.0, 0.18, distFromStern);
          float alpha = (arm * 0.72 + wash * 0.38) * ripple * fadeHead * fadeTail * uStrength * 0.62;
          vec3 col = mix(vec3(0.46, 0.68, 0.71), vec3(0.98, 0.97, 0.93), arm);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );
  const wakeGeo = trackGeo(new THREE.PlaneGeometry(0.86, 1.44));
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.position.set(0, 0.012, -1.02);
  wakeMesh.renderOrder = 2;
  waterBaseGroup.add(wakeMesh);

  // --- 2. Buoyant 3D empty wooden canopy boat assembly ---
  const boatBody = new THREE.Group();
  boatBody.name = 'skiff-hull-assembly';
  group.add(boatBody);

  // --- 3. Crisp 2.5D hand-painted standing scholar perched on the bow deck ---
  // Uses the exact same Song watercolor scholar atlas (`scholar-25d-v2.webp`, column 0 idle)
  // so face, celadon robe, and red ribbon read unmistakably even at 65-degree overhead pitch.
  const scholarHeight = 0.98;
  const scholarWidth = scholarHeight * (TRAVELER_ATLAS.width / TRAVELER_ATLAS.height);
  const scholarMat = trackMat(
    new THREE.SpriteMaterial({
      transparent: true,
      alphaTest: 0.08,
      depthTest: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  const scholarSprite = new THREE.Sprite(scholarMat);
  scholarSprite.name = 'skiff-bow-scholar';
  scholarSprite.center.set(0.5, 1 - TRAVELER_ATLAS.foot);
  scholarSprite.position.set(0, 0.10, 0.16);
  scholarSprite.scale.set(scholarWidth, scholarHeight, 1);
  scholarSprite.renderOrder = 10;
  boatBody.add(scholarSprite);

  let scholarTexture: THREE.Texture | null = null;
  let scholarFacing: TravelerDirection = 'se';

  const applyScholarDirection = (dir: TravelerDirection) => {
    if (!scholarTexture) return;
    const row = Math.max(0, TRAVELER_DIRECTIONS.indexOf(dir));
    // Column 0 is the crisp standing pose; flipY=true means row 0 sits at v=[7/8, 1].
    scholarTexture.offset.set(0, 1 - (row + 1) / TRAVELER_ATLAS.rows);
  };

  if (typeof window !== 'undefined') {
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      TRAVELER_ATLAS.src,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.repeat.set(1 / TRAVELER_ATLAS.columns, 1 / TRAVELER_ATLAS.rows);
        scholarTexture = tex;
        loadedResources.textures.push(tex);
        applyScholarDirection(scholarFacing);
        scholarMat.map = tex;
        scholarMat.opacity = 1;
        scholarMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Keep silent if offline/unavailable
      },
    );
  }

  // Async load the optimized empty 3D Song wooden canopy skiff GLB
  if (typeof fetch === 'function' && typeof window !== 'undefined') {
    void loadSkiffGlbBytes()
      .then((buffer) => {
        if (disposed) return;
        const loader = new GLTFLoader();
        loader.parse(
          buffer.slice(0),
          '',
          (gltf) => {
            if (disposed) return;
            const model = gltf.scene;
            model.name = 'skiff-glb-model';
            model.traverse((obj) => {
              if (!(obj instanceof THREE.Mesh)) return;
              obj.renderOrder = 3;
              if (obj.geometry) loadedResources.geometries.push(obj.geometry);
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mat of mats) {
                if (!mat) continue;
                loadedResources.materials.push(mat);
                if (mat instanceof THREE.MeshStandardMaterial) {
                  mat.roughness = Math.max(mat.roughness, 0.88);
                  mat.metalness = Math.min(mat.metalness, 0.03);
                  // Gently warm-deepen the cedar & bamboo weave so the hull stands out cleanly
                  // against light parchment terrain and white-cased route strokes.
                  mat.color.setHex(0xdfc6a4);
                  if (mat.map) {
                    loadedResources.textures.push(mat.map);
                    mat.emissiveMap = mat.map;
                    mat.emissive = new THREE.Color(0xffffff);
                    mat.emissiveIntensity = 0.09;
                  }
                  if (mat.normalMap) loadedResources.textures.push(mat.normalMap);
                  if (mat.roughnessMap) loadedResources.textures.push(mat.roughnessMap);
                  mat.needsUpdate = true;
                }
              }
            });
            boatBody.add(model);
          },
          () => {
            // Keep silent if GLB parse fails
          },
        );
      })
      .catch(() => {
        // Ignore network errors in offline/test environments
      });
  }

  // --- 4. Generous invisible hit box for effortless click-to-replay ---
  const hitGeo = trackGeo(new THREE.BoxGeometry(0.68, 1.15, 1.32));
  const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 0.45, 0.06);
  hitMesh.userData.isTravelerSkiff = true;
  group.add(hitMesh);

  // --- Smooth internal motion state ---
  let currentWake = 0;

  return {
    group,
    hitMesh,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    update({
      dt,
      elapsed,
      mode,
      position,
      yaw,
      cameraPosition,
      cameraDistance,
      maxScale,
      reducedMotion = false,
    }) {
      group.visible = true;
      // Refined miniature boat footprint (~66-76px long) paired with ~48-54px upright scholar
      const scale = skiffRenderScale(cameraDistance, maxScale);
      group.scale.setScalar(scale);
      group.position.copy(position);
      group.rotation.set(0, yaw, 0);

      // Keep the scholar fixed in world space (facing the boat's bow heading `yaw`):
      // as the user orbits the camera 360 degrees around the boat (moving or moored),
      // select all 8 painted views (front, sides, back) so the whole body can be inspected.
      const nextFacing = travelerDirection(
        Math.sin(yaw),
        Math.cos(yaw),
        cameraPosition.x - position.x,
        cameraPosition.z - position.z,
        scholarFacing,
      );
      if (nextFacing !== scholarFacing) {
        scholarFacing = nextFacing;
        applyScholarDirection(scholarFacing);
      }
      scholarSprite.userData.facing = scholarFacing;

      const safeDt = Math.min(0.05, Math.max(0, dt));
      const lerpAlpha = reducedMotion ? 1 : 1 - Math.exp(-safeDt * 8.5);

      let targetWake = 0;
      let bobAmp = 0.008;
      let rollAmp = 0.024;
      let pitchBias = 0;
      let waveFreq = 1.95;

      if (mode === 'boat-slow') {
        targetWake = 0.65;
        bobAmp = 0.01;
        rollAmp = 0.032;
        pitchBias = -0.022;
        waveFreq = 2.15;
      } else if (mode === 'boat') {
        targetWake = 0.82;
        bobAmp = 0.009;
        rollAmp = 0.028;
        waveFreq = 2.1;
      } else if (mode === 'boat-fast') {
        targetWake = 1.0;
        bobAmp = 0.011;
        rollAmp = 0.026;
        pitchBias = 0.016;
        waveFreq = 2.45;
      }

      currentWake += (targetWake - currentWake) * lerpAlpha;

      const isMoored = mode === 'boat-idle';
      if (reducedMotion || isMoored) {
        // Settle calmly at rest when moored at a stop (驻足态) or under reduced-motion preference.
        boatBody.position.y += (0 - boatBody.position.y) * lerpAlpha;
        boatBody.rotation.x += (0 - boatBody.rotation.x) * lerpAlpha;
        boatBody.rotation.y = 0;
        boatBody.rotation.z += (0 - boatBody.rotation.z) * lerpAlpha;
        scholarSprite.scale.set(scholarWidth, scholarHeight, 1);
      } else {
        const wave1 = Math.sin(elapsed * waveFreq);
        const wave2 = Math.cos(elapsed * (waveFreq * 0.72));
        boatBody.position.y = wave1 * bobAmp;
        boatBody.rotation.x = pitchBias + wave2 * 0.02;
        boatBody.rotation.z = wave1 * rollAmp;
        const breathe = 1 + Math.sin(elapsed * 2.3) * 0.014;
        scholarSprite.scale.set(scholarWidth, scholarHeight * breathe, 1);
      }

      wakeUniforms.uTime.value = reducedMotion ? 0 : elapsed;
      wakeUniforms.uStrength.value = currentWake;
      wakeMesh.visible = currentWake > 0.01;
      wakeMesh.scale.set(1, 1, 0.55 + currentWake * 0.65);
    },
    dispose() {
      disposed = true;
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const g of loadedResources.geometries) g.dispose();
      for (const m of loadedResources.materials) m.dispose();
      for (const t of loadedResources.textures) t.dispose();
    },
  };
}
