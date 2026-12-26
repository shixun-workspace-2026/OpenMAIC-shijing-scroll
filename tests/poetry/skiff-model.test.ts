import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createSongSkiffModel, SONG_SKIFF_GLB_URL } from '@/lib/poetry/skiff-model';

describe('Hybrid 3D empty canopy skiff + 2.5D bow scholar standee', () => {
  it('ships an optimized web-ready empty skiff GLB asset under 2 MB in public/', () => {
    const filePath = `public${SONG_SKIFF_GLB_URL}`;
    expect(existsSync(filePath)).toBe(true);
    const bytes = statSync(filePath).size;
    expect(bytes).toBeGreaterThan(50_000);
    expect(bytes).toBeLessThan(2_000_000);
  });

  it('builds buoyant 3D boat assembly, bow scholar sprite, water wake and clickable hit box', () => {
    const skiff = createSongSkiffModel();
    expect(skiff.group.name).toBe('song-skiff-traveler');
    expect(skiff.hitMesh.userData.isTravelerSkiff).toBe(true);
    expect(skiff.group.getObjectByName('skiff-hull-assembly')).toBeDefined();
    expect(skiff.group.getObjectByName('skiff-bow-scholar')).toBeInstanceOf(THREE.Sprite);
    expect((skiff.group.getObjectByName('skiff-bow-scholar') as THREE.Sprite).material.depthTest).toBe(true);
    expect(skiff.group.getObjectByName('skiff-water-base')).toBeDefined();
    skiff.dispose();
  });

  it('tracks arbitrary 3D heading smoothly and adapts compact boat scale & buoyancy across water modes', () => {
    const skiff = createSongSkiffModel();
    const pos = new THREE.Vector3(4.2, 0.5, -2.1);
    const camPos = new THREE.Vector3(4.2, 14, 6.5);

    skiff.update({
      dt: 0.016,
      elapsed: 0.5,
      mode: 'boat-fast',
      position: pos,
      yaw: Math.PI / 3,
      cameraPosition: camPos,
      cameraDistance: 15,
    });
    expect(skiff.group.visible).toBe(true);
    expect(skiff.group.position.distanceTo(pos)).toBeLessThan(1e-6);
    expect(skiff.group.rotation.y).toBeCloseTo(Math.PI / 3);
    expect(skiff.group.scale.x).toBeGreaterThanOrEqual(0.52);
    expect(skiff.group.scale.x).toBeLessThanOrEqual(1.48);

    const hull = skiff.group.getObjectByName('skiff-hull-assembly')!;
    expect(Math.abs(hull.position.y) + Math.abs(hull.rotation.z)).toBeGreaterThan(0);

    // Orbiting 360 degrees around a moored boat (`yaw = 0`, bow pointing +Z) reveals front, sides, and back
    const sprite = skiff.group.getObjectByName('skiff-bow-scholar') as THREE.Sprite;
    const orbitCases: Array<[THREE.Vector3, string]> = [
      [new THREE.Vector3(pos.x, 12, pos.z + 10), 's'], // in front of bow -> front face
      [new THREE.Vector3(pos.x - 10, 12, pos.z), 'e'], // starboard -> right profile
      [new THREE.Vector3(pos.x, 12, pos.z - 10), 'n'], // behind stern -> full back
      [new THREE.Vector3(pos.x + 10, 12, pos.z), 'w'], // port -> left profile
    ];
    for (const [cam, expected] of orbitCases) {
      skiff.update({
        dt: 0.016,
        elapsed: 1.0,
        mode: 'boat-idle',
        position: pos,
        yaw: 0,
        cameraPosition: cam,
        cameraDistance: 15,
      });
      expect(sprite.userData.facing).toBe(expected);
    }

    // Reduced motion keeps hull level
    skiff.update({
      dt: 0.016,
      elapsed: 4.0,
      mode: 'boat-fast',
      position: pos,
      yaw: 0,
      cameraPosition: camPos,
      cameraDistance: 24,
      reducedMotion: true,
    });
    expect(hull.position.y).toBe(0);
    expect(hull.rotation.x).toBe(0);
    expect(hull.rotation.z).toBe(0);

    skiff.setVisible(false);
    expect(skiff.group.visible).toBe(false);
    skiff.dispose();
  });
});
