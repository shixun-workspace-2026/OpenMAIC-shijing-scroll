import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { isHanshanLocation, loadHanshanLandmark, seatHanshanOnTerrain } from '@/lib/poetry/hanshan-landmark';
import { mapLandmarkForPlace, visibleLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { isTaishanLocation } from '@/lib/poetry/taishan-landmark';

const place = { id: 'hanshan-temple', lng: 120.5683, lat: 31.3112 };
const data = JSON.parse(readFileSync('public/poetry/landmarks/hanshan-v1.json', 'utf8'));
afterEach(() => vi.unstubAllGlobals());

describe('Hanshan map landmark', () => {
  it('uses the versioned model resource so a browser cannot retain the unmounted bell', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => data })));
    await loadHanshanLandmark();
    expect(fetch).toHaveBeenCalledWith('/poetry/landmarks/hanshan-v1.json?v=2');
  });

  it('recognizes the temple without substituting the neighboring bridge or city', () => {
    expect(mapLandmarkForPlace(place)?.id).toBe('hanshan-temple');
    expect(isHanshanLocation({ name: '枫桥寺', lng: 120.5683, lat: 31.3112 })).toBe(true);
    expect(mapLandmarkForPlace({ id: 'fengqiao', name: '枫桥', lng: 120.5665, lat: 31.3145 })).toBeUndefined();
    expect(mapLandmarkForPlace({ id: 'gusu-suzhou', name: '姑苏', lng: 120.5853, lat: 31.2989 })).toBeUndefined();
    expect(isHanshanLocation({ ...place, lng: 108.94 })).toBe(false);
    expect(isHanshanLocation({ ...place, lat: null })).toBe(false);
    expect(mapLandmarkForPlace({ id: 'changan-xian', lng: 108.9402, lat: 34.3416 })?.id).toBe('changan-xian');
    expect(mapLandmarkForPlace({ id: 'mt-taishan', lng: 117.1, lat: 36.26 })?.id).toBe('taishan');
    expect(isTaishanLocation({ name: '岱宗', lng: 117.1, lat: 36.26 })).toBe(true);
  });

  it('loads independently owned models and seats the foundation and contact shadow on sloping terrain', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => data })));
    const model = await loadHanshanLandmark();
    const second = await loadHanshanLandmark();
    expect(model).not.toBe(second);
    const firstBell = model.getObjectByName('visible-bronze-bell') as THREE.Mesh;
    const secondBell = second.getObjectByName('visible-bronze-bell') as THREE.Mesh;
    expect(firstBell.geometry).not.toBe(secondBell.geometry);
    expect(firstBell.material).not.toBe(secondBell.material);
    const terrain = (x: number, z: number) => .3 + x * .1 + z * .07;
    seatHanshanOnTerrain(model, 10, 20, terrain);
    const foundation = model.getObjectByName('terrain-foundation') as THREE.Mesh;
    const pos = foundation.geometry.getAttribute('position');
    let buried = 0;
    for (let i = 0; i < pos.count; i++) {
      const world = foundation.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, i));
      if (pos.getY(i) < 0) {
        expect(world.y - terrain(world.x, world.z)).toBeCloseTo(-.025, 4);
        buried++;
      }
    }
    expect(buried).toBeGreaterThan(0);
    const shadow = model.getObjectByName('terrain-contact-shadow') as THREE.Mesh;
    const shadowPos = shadow.geometry.getAttribute('position');
    for (let i = 0; i < shadowPos.count; i++) {
      const world = shadow.localToWorld(new THREE.Vector3().fromBufferAttribute(shadowPos, i));
      expect(world.y - terrain(world.x, world.z)).toBeCloseTo(.004, 4);
    }
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(.8);
    expect(size.x).toBeLessThan(1);
    expect(new THREE.Box3().setFromObject(firstBell).min.y).toBeGreaterThan(.45);
    expect(firstBell.position.z).toBeGreaterThan(.25);
    expect(model.getObjectByName('bell-assembly')?.getObjectByName('visible-bronze-bell')).toBeTruthy();
    expect(model.getObjectByName('bell-assembly')?.getObjectByName('bell-clapper')).toBeTruthy();
    expect(Number.isFinite(model.userData.labelHeight)).toBe(true);
  });

  it('hides only the active model’s fallback and restores it when the model is hidden', () => {
    const model = new THREE.Group();
    model.userData.landmarkId = 'hanshan-temple';
    expect(visibleLandmarkForPlace(model, place)).toBe(true);
    expect(visibleLandmarkForPlace(model, { id: 'changan-xian', lng: 108.9402, lat: 34.3416 })).toBe(false);
    model.visible = false;
    expect(visibleLandmarkForPlace(model, place)).toBe(false);
    expect(visibleLandmarkForPlace(null, place)).toBe(false);
  });
});
