import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { attachFrontierBeaconFire, FRONTIER_HEARTH } from '@/lib/poetry/frontier-beacon';

describe('frontier beacon fire', () => {
  it('uses one fire volume with a root fixed in the hearth through animation and map rotation', () => {
    const root = new THREE.Group();
    root.scale.setScalar(0.35);
    root.rotation.y = -0.34;
    const fire = attachFrontierBeaconFire(root);
    const flame = fire.getObjectByName('beacon-flame-volume') as THREE.Mesh;
    for (const time of [0, 0.3, 1.7, 4.6, 30]) {
      root.userData.update(time, false);
      root.rotation.y += 0.6;
      root.updateMatrixWorld(true);
      const bottom = new THREE.Vector3(0, 0, 0).applyMatrix4(flame.matrixWorld);
      const hearth = new THREE.Vector3(
        FRONTIER_HEARTH.x,
        FRONTIER_HEARTH.y,
        FRONTIER_HEARTH.z,
      ).applyMatrix4(root.matrixWorld);
      expect(bottom.distanceTo(hearth)).toBeLessThan(1e-7);
    }
    expect(fire.children.filter((object) => object.name === 'beacon-flame-volume')).toHaveLength(1);
    expect(attachFrontierBeaconFire(root)).toBe(fire);
    expect(root.children.filter((object) => object.name === 'frontier-beacon-fire')).toHaveLength(
      1,
    );
    expect((flame.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending);
    expect(fire.children.some((object) => object.name.includes('halo'))).toBe(false);
  });

  it('freezes fire motion when requested and resumes without moving the emitter', () => {
    const root = new THREE.Group();
    root.position.set(3, 1, -2);
    root.rotation.y = 1;
    root.scale.setScalar(0.35);
    const fire = attachFrontierBeaconFire(root);
    const flame = fire.getObjectByName('beacon-flame-volume') as THREE.Mesh;
    const material = flame.material as THREE.ShaderMaterial;
    root.userData.update(12, false);
    expect(material.uniforms.time.value).toBe(12);
    root.userData.update(13, true);
    expect(material.uniforms.time.value).toBe(0);
    root.userData.update(50, true);
    expect(material.uniforms.time.value).toBe(0);
    root.userData.update(51, false);
    expect(material.uniforms.time.value).toBe(51);
    expect(material.depthTest).toBe(true);
    expect(fire.userData.ignoreLabelBounds).toBe(true);
  });
});
