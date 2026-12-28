import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  attachLakePondWater,
  computeLakePondMasks,
  type LandmarkAnimationState,
} from '@/lib/poetry/lake-pond-water';
import { seatGlbLandmarkOnTerrain } from '@/lib/poetry/landmark-archetypes';

function readRealLakePondGeometry(): THREE.BufferGeometry {
  const buf = readFileSync('public/poetry/landmarks/archetypes/lake-pond.glb');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen + 8;
  const acc = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = binOff + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 12;
  const positions = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count; i++) {
    positions[i * 3] = buf.readFloatLE(off + i * stride);
    positions[i * 3 + 1] = buf.readFloatLE(off + i * stride + 4);
    positions[i * 3 + 2] = buf.readFloatLE(off + i * stride + 8);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

describe('lake pond real-mesh animated water', () => {
  it('segments the real lake-pond.glb vertices into water, lotus, fish, and stationary rocks', () => {
    const geometry = readRealLakePondGeometry();
    const mask = computeLakePondMasks(geometry);
    const pos = geometry.getAttribute('position');

    let waterCount = 0;
    let lotusCount = 0;
    let fishCount = 0;
    let rockStaticCount = 0;
    let rockMovedCount = 0;

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const wWater = mask.getX(i);
      const wLotus = mask.getY(i);
      const wFish = mask.getZ(i);
      if (wWater > 0.5) waterCount++;
      if (wLotus > 0.5) lotusCount++;
      if (wFish > 0.5) fishCount++;
      if (y > 0.22) {
        rockStaticCount++;
        if (wWater + wLotus + wFish > 0.01) rockMovedCount++;
      }
    }

    expect(waterCount).toBeGreaterThan(8000);
    expect(lotusCount).toBeGreaterThan(500);
    expect(fishCount).toBeGreaterThan(300);
    expect(rockStaticCount).toBeGreaterThan(1000);
    expect(rockMovedCount).toBe(0);
  });

  it('enhances the real GLB mesh material directly without adding pasted overlay rings', () => {
    const root = new THREE.Group();
    const geometry = new THREE.PlaneGeometry(1.8, 1.7, 8, 8);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.88 });
    const mesh = new THREE.Mesh(geometry, material);
    root.add(mesh);

    const uniforms = attachLakePondWater(root);
    expect(attachLakePondWater(root)).toBe(uniforms);
    // No separate flat overlay rings added
    expect(root.children).toHaveLength(1);
    expect(geometry.getAttribute('aPondMask')).toBeInstanceOf(THREE.BufferAttribute);
    expect(material.userData.pondWaterEnhanced).toBe(true);
    expect(material.customProgramCacheKey()).toBe('lake-pond-living-water-v2');

    // Simulate Three.js r160 shader compilation hook
    const mockShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    material.onBeforeCompile(mockShader as never, {} as never);
    expect(mockShader.uniforms.uTime).toBe(uniforms.uTime);
    expect(mockShader.vertexShader).toContain('attribute vec4 aPondMask;');
    expect(mockShader.vertexShader).toContain('pondWaveHeightAndGrad');
    expect(mockShader.fragmentShader).toContain('pondUvOffset');
    expect(mockShader.fragmentShader).toContain('waterSpec');
    // Guard against GLSL ES reserved keywords (e.g. `active`) that silently break WebGL compilation
    expect(mockShader.vertexShader).not.toMatch(/\bfloat\s+(active|filter|input|output|common)\b/);
    expect(mockShader.fragmentShader).not.toMatch(/\bfloat\s+(active|filter|input|output|common)\b/);
  });

  it('activates physical ripple strength & lock-on wave pulse on focus and respects reducedMotion', () => {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.2, 1.6),
      new THREE.MeshStandardMaterial(),
    );
    root.add(mesh);

    const uniforms = attachLakePondWater(root);
    const update = root.userData.update as (
      elapsed: number,
      reducedMotion?: boolean,
      state?: LandmarkAnimationState,
    ) => void;

    update(1.0, false, { focused: false, hovered: false });
    expect(uniforms.uTime.value).toBe(1.0);
    expect(uniforms.uFocus.value).toBe(0);

    update(1.1, false, { focused: false, hovered: true });
    expect(uniforms.uHover.value).toBeGreaterThan(0.2);

    // Lock triggers immediate physical drop wave (uPulseAge === 0) and ramps uFocus
    update(2.0, false, { focused: true, hovered: false });
    expect(uniforms.uPulseAge.value).toBe(0);
    expect(uniforms.uFocus.value).toBeGreaterThan(0.2);

    update(3.4, false, { focused: true, hovered: false });
    expect(uniforms.uPulseAge.value).toBeCloseTo(0.5, 2);

    update(5.2, false, { focused: true, hovered: false });
    expect(uniforms.uPulseAge.value).toBe(1);
    expect(uniforms.uFocus.value).toBeGreaterThan(0.7);

    // Reduced motion freezes time cleanly
    update(6.0, true, { focused: true, hovered: false });
    expect(uniforms.uTime.value).toBe(0);
    expect(uniforms.uPulseAge.value).toBe(1);
  });

  it('stays level and preserves vertex masks when seated by seatGlbLandmarkOnTerrain', () => {
    const root = new THREE.Group();
    root.userData.archetypeId = 'lake-pond';
    const geometry = new THREE.PlaneGeometry(1.8, 1.7, 4, 4);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    root.add(mesh);
    attachLakePondWater(root);

    seatGlbLandmarkOnTerrain(root, 4, -2, (x, z) => x * 0.2 + z * 0.1, { scale: 0.65 });
    expect(geometry.getAttribute('aPondMask')).toBeInstanceOf(THREE.BufferAttribute);
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeCloseTo(0);
    }
  });
});
