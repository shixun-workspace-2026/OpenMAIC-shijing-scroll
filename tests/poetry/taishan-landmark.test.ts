import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { isTaishanLocation, loadTaishanLandmark, seatTaishanOnTerrain } from '@/lib/poetry/taishan-landmark';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';

const data = JSON.parse(readFileSync('public/poetry/landmarks/taishan-v1.json', 'utf8'));
afterEach(() => vi.unstubAllGlobals());

describe('Tai Mountain peak landmark', () => {
  it('recognizes both the mountain marker and the gazetteer place', () => {
    expect(isTaishanLocation({ id: 'mt-taishan', lng: 117.1, lat: 36.26 })).toBe(true);
    expect(isTaishanLocation({ ancientName: '岱宗', lng: 117.1, lat: 36.26 })).toBe(true);
    expect(mapLandmarkForPlace({ id: 'mt-taishan', lng: 117.1, lat: 36.26 })?.id).toBe('taishan');
    expect(isTaishanLocation({ name: '泰山', lng: 108.94, lat: 34.34 })).toBe(false);
  });

  it('keeps a thin footprint, readable peak and gate above sloping terrain', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => data })));
    const model = await loadTaishanLandmark();
    const terrain = (x: number, z: number) => .25 + x * .04 + z * .03;
    seatTaishanOnTerrain(model, 10, 20, terrain);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(size.x).toBeLessThan(4);
    expect(size.z).toBeLessThan(3.5);
    expect(size.y).toBeGreaterThan(.4);
    expect(model.getObjectByName('terrain-foundation')).toBeTruthy();
    expect(Number.isFinite(model.userData.labelHeight)).toBe(true);
  });
});
