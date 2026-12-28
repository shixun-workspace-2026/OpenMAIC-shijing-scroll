import * as THREE from 'three';

/**
 * Measured directly from `public/poetry/landmarks/archetypes/lake-pond.glb`:
 * - Open water surface: y <= 0.036 (outer radii rx ≈ 0.91, rz ≈ 0.87)
 * - Tall Song-ink rocks: top-left quadrant (y > 0.17 or x < -0.22 && z < -0.16)
 * - Floating white lotus & celadon lily pads: mid-left (x < 0.14, z > -0.34, y ∈ [0.036, 0.175])
 * - Two 3D ink fish: right pocket (x ∈ [0.36, 0.88], z ∈ [0.12, 0.40], y > 0.036)
 *
 * Instead of pasting a separate flat ring overlay on top of a frozen model, we segment
 * the real GLB mesh vertices into a per-vertex `aPondMask` attribute and inject true 3D
 * wave displacement, floating lotus bobbing, subtle fish swimming/tail-sway, per-pixel
 * UV refraction, and analytical PBR water normal perturbation directly into the model's
 * own `MeshStandardMaterial` via `onBeforeCompile`.
 */
export const LAKE_POND_WATER_RADII = { rx: 0.91, rz: 0.87 } as const;

export interface LandmarkAnimationState {
  readonly focused?: boolean;
  readonly hovered?: boolean;
}

export interface LakePondUniforms {
  uTime: { value: number };
  uFocus: { value: number };
  uHover: { value: number };
  uPulseAge: { value: number };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Compute per-vertex semantic weights `[water, lotus, fish, edgeFade]` directly from
 * a `lake-pond.glb` mesh's local vertex positions.
 */
export function computeLakePondMasks(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const pos = geometry.getAttribute('position');
  const count = pos ? pos.count : 0;
  const data = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const r = Math.hypot(x / LAKE_POND_WATER_RADII.rx, z / LAKE_POND_WATER_RADII.rz);
    const edgeFade = 1 - smoothstep(0.76, 0.99, r);

    // Rock exclusion: tall stones in top-left quadrant stay 100% solid and stationary
    const inRockFootprint =
      (1 - smoothstep(-0.36, -0.14, x)) * (1 - smoothstep(-0.24, -0.02, z));
    const isTallRock = smoothstep(0.155, 0.195, y);

    // 1. Water surface mask (y <= 0.036, outside tall rock base)
    const waterHeightMask = 1 - smoothstep(0.032, 0.044, y);
    const waterMask = waterHeightMask * (1 - inRockFootprint * 0.85) * (1 - isTallRock);

    // 2. Two 3D ink fish (right side raised cluster x ∈ [0.36, 0.88], z ∈ [0.12, 0.40], y > 0.034)
    const inFishX = smoothstep(0.32, 0.40, x) * (1 - smoothstep(0.84, 0.92, x));
    const inFishZ = smoothstep(0.10, 0.16, z) * (1 - smoothstep(0.36, 0.44, z));
    const fishHeightMask = smoothstep(0.032, 0.046, y) * (1 - smoothstep(0.15, 0.19, y));
    const fishMask = inFishX * inFishZ * fishHeightMask;

    // 3. White lotus & celadon lily pads (mid-left floating elements, excluding tall rocks & fish)
    const inLotusX = (1 - smoothstep(-0.04, 0.16, x)) * smoothstep(-0.88, -0.74, x);
    const inLotusZ = smoothstep(-0.34, -0.20, z) * (1 - smoothstep(0.30, 0.44, z));
    const lotusHeightMask = smoothstep(0.032, 0.048, y) * (1 - smoothstep(0.15, 0.185, y));
    const lotusMask =
      inLotusX * inLotusZ * lotusHeightMask * (1 - inRockFootprint * 0.7) * (1 - fishMask);

    data[i * 4] = waterMask;
    data[i * 4 + 1] = lotusMask;
    data[i * 4 + 2] = fishMask;
    data[i * 4 + 3] = edgeFade;
  }

  return new THREE.BufferAttribute(data, 4);
}

const SHARED_WAVE_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uFocus;
  uniform float uHover;
  uniform float uPulseAge;

  // Smooth concentric wave packet: calm, broad circular ripple traveling slowly outward
  float pondRippleValue(vec2 p, vec2 center, float phase, float maxR, float waveWidth) {
    float radius = mix(0.04, maxR, phase);
    float d = length(p - center) - radius;
    float env = exp(-(d * d) / (waveWidth * waveWidth));
    float life = smoothstep(0.0, 0.16, phase) * (1.0 - smoothstep(0.60, 1.0, phase));
    return sin((d / waveWidth) * 2.1) * env * life;
  }

  // Analytical height + 2D spatial gradient (dh/dx, dh/dz) in local pond XZ coordinates
  vec3 pondWaveHeightAndGrad(vec2 p, float t, float focus, float hover, float pulseAge) {
    float pondActivity = clamp(focus + hover * 0.35, 0.0, 1.0);
    float eps = 0.018;

    float hC = 0.0;
    float hX = 0.0;
    float hZ = 0.0;

    // Single serene ripple origin in the open-water mirror (no colliding chaotic wave centers)
    vec2 cMain = vec2(0.04, 0.08);

    // Slow, meditative pace: ~7.2s per ripple sweep, 2 widely spaced rings (~3.6s apart)
    float ph0 = fract(t * 0.14);
    float ph1 = fract(t * 0.14 + 0.5);

    for (int k = 0; k < 3; k++) {
      vec2 q = p + (k == 1 ? vec2(eps, 0.0) : (k == 2 ? vec2(0.0, eps) : vec2(0.0)));

      // One ultra-gentle slow ambient surface breath
      float swell =
        sin(q.x * 3.4 + q.y * 2.2 - t * 0.45) * 0.0014 +
        cos(q.x * 2.4 - q.y * 3.1 + t * 0.36) * 0.0010;

      // Calm concentric ripples (whisper-soft when idle, clearly graceful when locked/focused)
      float focusWave =
        (pondRippleValue(q, cMain, ph0, 0.84, 0.115) +
         pondRippleValue(q, cMain, ph1, 0.84, 0.115)) * (0.0018 + pondActivity * 0.0068);

      // Single graceful lock-on drop ripple sweeping center -> rim over 2.8s
      float pulseWave = pulseAge < 1.0
        ? pondRippleValue(q, cMain, pulseAge, 0.88, 0.125) * 0.0105
        : 0.0;

      float h = swell + focusWave + pulseWave;
      if (k == 0) hC = h;
      else if (k == 1) hX = h;
      else hZ = h;
    }

    return vec3(hC, (hX - hC) / eps, (hZ - hC) / eps);
  }
`;

function enhanceLakePondMaterial(
  mat: THREE.MeshStandardMaterial,
  uniforms: LakePondUniforms,
): void {
  if (mat.userData.pondWaterEnhanced) return;
  mat.userData.pondWaterEnhanced = true;
  mat.userData.pondUniforms = uniforms;
  mat.customProgramCacheKey = () => 'lake-pond-living-water-v2';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uFocus = uniforms.uFocus;
    shader.uniforms.uHover = uniforms.uHover;
    shader.uniforms.uPulseAge = uniforms.uPulseAge;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aPondMask;
        varying vec4 vPondMask;
        varying vec2 vPondLocalXZ;
        varying vec3 vPondAxisX;
        varying vec3 vPondAxisZ;
        ${SHARED_WAVE_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPondMask = aPondMask;
        vPondLocalXZ = vec2(position.x, position.z);
        vPondAxisX = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vPondAxisZ = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);

        if (aPondMask.x + aPondMask.y + aPondMask.z > 0.001) {
          vec3 wave = pondWaveHeightAndGrad(vPondLocalXZ, uTime, uFocus, uHover, uPulseAge);
          float h = wave.x;
          float pondActivity = clamp(uFocus + uHover * 0.35, 0.0, 1.0);

          // 1. Real 3D water surface undulation
          transformed.y += h * aPondMask.x * aPondMask.w;

          // 2. Real 3D floating lotus & lily pads breathing gently with passing ripples
          float lotusBob = h * 0.55 + sin(uTime * 0.65 + position.x * 2.5) * (0.0014 + pondActivity * 0.0012);
          transformed.y += lotusBob * aPondMask.y;

          // 3. Real 3D ink fish leisurely drifting & gently swaying their tails
          if (aPondMask.z > 0.001) {
            float bodyAlong = (position.x - 0.58) * 10.0 + (position.z - 0.25) * 7.0;
            float tailSwish = sin(uTime * 1.65 - bodyAlong) * (0.004 + pondActivity * 0.003);
            float glide = sin(uTime * 0.42) * (0.010 + pondActivity * 0.006);
            transformed.x += (-0.72 * glide + 0.68 * tailSwish) * aPondMask.z;
            transformed.z += (0.68 * glide + 0.72 * tailSwish) * aPondMask.z;
            transformed.y += (h * 0.45 + sin(uTime * 0.85) * 0.0012) * aPondMask.z;
          }
        }`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vPondMask;
        varying vec2 vPondLocalXZ;
        varying vec3 vPondAxisX;
        varying vec3 vPondAxisZ;
        ${SHARED_WAVE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 pondWaveFrag = vec3(0.0);
        float pondWaterMask = vPondMask.x * vPondMask.w;
        vec2 pondUvOffset = vec2(0.0);
        if (pondWaterMask > 0.005) {
          pondWaveFrag = pondWaveHeightAndGrad(vPondLocalXZ, uTime, uFocus, uHover, uPulseAge);
          float pondActivity = clamp(uFocus + uHover * 0.35, 0.0, 1.0);
          // Delicate water refraction without smearing neighboring lotus or fish edges
          pondUvOffset = clamp(pondWaveFrag.yz * (0.005 + pondActivity * 0.008), vec2(-0.007), vec2(0.007)) * pondWaterMask;
        }
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv + pondUvOffset );
          diffuseColor *= sampledDiffuseColor;
        #endif
        if (pondWaterMask > 0.005) {
          // Restrained Song-celadon wave crest & trough tonal relief
          float waveHeightNorm = clamp(pondWaveFrag.x * 75.0, -1.0, 1.0);
          vec3 troughTint = vec3(0.89, 0.95, 0.96);
          vec3 crestTint = vec3(1.07, 1.09, 1.07);
          vec3 waterMod = mix(troughTint, crestTint, waveHeightNorm * 0.5 + 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * waterMod, pondWaterMask * 0.65);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv + pondUvOffset );
          totalEmissiveRadiance *= emissiveColor.rgb;
        #endif
        if (pondWaterMask > 0.005) {
          float pondActivity = clamp(uFocus + uHover * 0.35, 0.0, 1.0);
          vec3 waterViewDir = normalize(vViewPosition);
          vec3 waterLightDir = normalize(vec3(0.42, 0.78, 0.46));
          vec3 waterHalfVec = normalize(waterLightDir + waterViewDir);
          float waterSpec = pow(max(dot(normal, waterHalfVec), 0.0), 28.0);
          totalEmissiveRadiance += vec3(0.92, 0.97, 0.94) * waterSpec * (0.10 + pondActivity * 0.20) * pondWaterMask;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
          roughnessFactor *= texelRoughness.g;
        #endif
        // Keep rocks & lotus authentically matte Song painting while giving water a silky satin sheen
        if (pondWaterMask > 0.005) {
          roughnessFactor = mix(roughnessFactor, 0.38, pondWaterMask * 0.78);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (pondWaterMask > 0.005) {
          float pondActivity = clamp(uFocus + uHover * 0.35, 0.0, 1.0);
          float normalGain = (0.95 + pondActivity * 1.45) * pondWaterMask;
          vec3 rippleOffset =
            normalize(vPondAxisX) * (-pondWaveFrag.y * normalGain) +
            normalize(vPondAxisZ) * (-pondWaveFrag.z * normalGain);
          normal = normalize(normal + rippleOffset);
        }`,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Upgrade every `lake-pond` GLB instance so the actual 3D water surface, floating lotus,
 * lily pads, and two ink fish animate directly in Three.js PBR shaders (zero pasted flat rings).
 */
export function attachLakePondWater(root: THREE.Group): LakePondUniforms {
  const existing = root.userData.lakePondUniforms as LakePondUniforms | undefined;
  if (existing) return existing;

  const uniforms: LakePondUniforms = {
    uTime: { value: 0 },
    uFocus: { value: 0 },
    uHover: { value: 0 },
    uPulseAge: { value: 1 },
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.terrainShadow || obj.userData.ignoreLabelBounds) return;
    if (!obj.geometry.getAttribute('aPondMask')) {
      obj.geometry.setAttribute('aPondMask', computeLakePondMasks(obj.geometry));
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        enhanceLakePondMaterial(mat, uniforms);
      }
    }
  });

  let lastElapsed: number | null = null;
  let focusLevel = 0;
  let hoverLevel = 0;
  let wasFocused = false;
  let pulseStartTime = -10;

  const priorUpdate = root.userData.update as
    | ((elapsed: number, reducedMotion: boolean, state?: LandmarkAnimationState) => void)
    | undefined;

  const update = (
    elapsed: number,
    reducedMotion = false,
    state?: LandmarkAnimationState,
  ) => {
    priorUpdate?.(elapsed, reducedMotion, state);
    const dt = lastElapsed === null ? 0.016 : Math.min(0.12, Math.max(0, elapsed - lastElapsed));
    lastElapsed = elapsed;

    const focused = Boolean(state?.focused);
    const hovered = Boolean(state?.hovered);

    if (focused && !wasFocused && !reducedMotion) {
      pulseStartTime = elapsed;
    }
    wasFocused = focused;

    const targetFocus = focused ? 1 : 0;
    const targetHover = hovered ? 1 : 0;
    const blend = reducedMotion ? 1 : Math.min(1, dt * 4.5);
    focusLevel += (targetFocus - focusLevel) * blend;
    hoverLevel += (targetHover - hoverLevel) * blend;

    uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    uniforms.uFocus.value = focusLevel;
    uniforms.uHover.value = hoverLevel;
    uniforms.uPulseAge.value = reducedMotion
      ? 1
      : Math.min(1, Math.max(0, (elapsed - pulseStartTime) / 2.8));
  };

  root.userData.lakePondUniforms = uniforms;
  root.userData.update = update;
  update(0, false);
  return uniforms;
}
