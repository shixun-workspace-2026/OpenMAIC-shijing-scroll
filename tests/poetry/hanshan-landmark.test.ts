import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isHanshanLocation, loadHanshanLandmark, seatHanshanOnTerrain } from '@/lib/poetry/hanshan-landmark';
import { mapLandmarkForPlace, visibleLandmarkForPlace } from '@/lib/poetry/map-landmarks';

const place = { id: 'hanshan-temple', lng: 120.5683, lat: 31.3112 };
const modelBytes = readFileSync('public/poetry/landmarks/archetypes/temple-bell.glb');
function mockModelLoad() {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => Uint8Array.from(modelBytes).buffer })));
  vi.spyOn(GLTFLoader.prototype, 'parse').mockImplementation((_bytes, _path, onLoad) => {
    const scene = new THREE.Group();
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1, 1.35), new THREE.MeshStandardMaterial());
    hall.position.y = .5;
    scene.add(hall);
    onLoad({ scene } as GLTF);
  });
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Hanshan map landmark', () => {
  it('loads the optimized temple hall GLB rather than the old bell pavilion JSON', async () => {
    expect(modelBytes.subarray(0,4).toString()).toBe('glTF');
    expect(modelBytes.length).toBeLessThan(2_500_000);
    const gltf = JSON.parse(modelBytes.subarray(20,20+modelBytes.readUInt32LE(12)).toString());
    expect(gltf.images.length).toBeGreaterThan(0);
    expect(gltf.meshes.length).toBeGreaterThan(0);
    mockModelLoad();
    const model = await loadHanshanLandmark();
    expect(fetch).toHaveBeenCalledWith('/poetry/landmarks/archetypes/temple-bell.glb');
    expect(model.userData.archetypeId).toBe('temple-bell');
  });

  it('recognizes the temple without substituting the neighboring bridge or city', () => {
    expect(mapLandmarkForPlace(place)?.id).toBe('hanshan-temple');
    expect(isHanshanLocation({ name: '枫桥寺', lng: 120.5683, lat: 31.3112 })).toBe(true);
    expect(isHanshanLocation({ id: 'fengqiao', name: '枫桥', lng: 120.5665, lat: 31.3145 })).toBe(false);
    expect(mapLandmarkForPlace({ id: 'fengqiao', name: '枫桥', lng: 120.5665, lat: 31.3145 })?.id).toBe('fengqiao');
    expect(isHanshanLocation({ id: 'gusu-suzhou', name: '姑苏', lng: 120.5853, lat: 31.2989 })).toBe(false);
    expect(mapLandmarkForPlace({ id: 'gusu-suzhou', name: '姑苏', lng: 120.5853, lat: 31.2989 })?.id).toBe('gusu-suzhou');
    expect(isHanshanLocation({ ...place, lng: 108.94 })).toBe(false);
    expect(isHanshanLocation({ ...place, lat: null })).toBe(false);
    expect(mapLandmarkForPlace({ id: 'changan-xian', lng: 108.9402, lat: 34.3416 })?.id).toBe('changan-xian');
    // The uploaded mountain symbol complements the real SRTM terrain.
    expect(mapLandmarkForPlace({ id: 'mt-taishan', name: '泰山', category: 'mountain', lng: 117.1, lat: 36.26 })?.archetype).toBe('mountain-peak');
  });

  it('loads disposable instances and seats the temple shadow on terrain', async () => {
    mockModelLoad();
    const model = await loadHanshanLandmark();
    const second = await loadHanshanLandmark();
    expect(model).not.toBe(second);
    const firstMesh = model.getObjectByName('temple-bell-mesh')!.children[0] as THREE.Mesh;
    const secondMesh = second.getObjectByName('temple-bell-mesh')!.children[0] as THREE.Mesh;
    expect(firstMesh.geometry).not.toBe(secondMesh.geometry);
    expect(firstMesh.material).not.toBe(secondMesh.material);
    const terrain = (x: number, z: number) => .3 + x * .1 + z * .07;
    seatHanshanOnTerrain(model, 10, 20, terrain);
    const shadow = model.getObjectByName('terrain-contact-shadow') as THREE.Mesh;
    const positions = shadow.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const world = shadow.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i));
      expect(world.y - terrain(world.x,world.z)).toBeCloseTo(.006,4);
    }
    expect(Number.isFinite(model.userData.labelHeight)).toBe(true);
    expect(model.position.x).toBe(10);
    expect(model.position.z).toBe(20);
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
