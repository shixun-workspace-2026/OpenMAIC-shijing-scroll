import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CHANGAN_MAP_SCALE,
  isChanganLocation,
  seatChanganOnTerrain,
  loadChanganLandmark,
  changanFocusView,
} from '@/lib/poetry/changan-landmark';
import { decodeTerrain, TERRAIN_WIDTH, TERRAIN_DEPTH } from '@/lib/poetry/terrain-height';

describe('Chang’an relief landmark', () => {
  it('contains one compact pavilion without city walls or a shared display plinth', () => {
    const data = JSON.parse(readFileSync('public/poetry/landmarks/changan-v3.json', 'utf8'));
    const model = new THREE.ObjectLoader().parse(data);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(size.x).toBeLessThan(2.7);
    expect(size.z).toBeLessThan(1.9);
    expect(size.y).toBeLessThan(3.5);
    expect(model.children).toHaveLength(1);
    expect(model.children[0].name).toBe('changan-pavilion');
    expect(
      model.children.every((part) => part.userData.terrainPart && part.name !== 'plinth'),
    ).toBe(true);
    const restored = new THREE.ObjectLoader().parse(model.toJSON());
    expect(
      new THREE.Box3().setFromObject(restored).getSize(new THREE.Vector3()).distanceTo(size),
    ).toBeLessThan(0.001);
  });

  it('recognizes the city and itinerary stops while excluding nearby unrelated places', () => {
    expect(isChanganLocation({ id: 'changan-xian', lng: 108.9402, lat: 34.3416 })).toBe(true);
    expect(isChanganLocation({ ancientName: '长安', lng: 108.94, lat: 34.34 })).toBe(true);
    expect(isChanganLocation({ name: '长安', lng: 120, lat: 30 })).toBe(false);
    expect(isChanganLocation({ name: '咸阳', lng: 108.8, lat: 34.3 })).toBe(false);
    expect(isChanganLocation({ name: '长安', lng: null, lat: null })).toBe(false);
  });

  it('keeps the pavilion upright and joins its foundation and shadow to sloping ground', async () => {
    const data = JSON.parse(readFileSync('public/poetry/landmarks/changan-v3.json', 'utf8'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => data })),
    );
    const model = await loadChanganLandmark();
    vi.unstubAllGlobals();
    const terrain = (x: number, z: number) => 0.4 + x * 0.2 + z * 0.1;
    seatChanganOnTerrain(model, 10, 20, terrain);
    expect(model.scale.x).toBe(CHANGAN_MAP_SCALE);
    expect(
      Math.abs(model.children[0].rotation.x) +
        Math.abs(model.children[0].rotation.y) +
        Math.abs(model.children[0].rotation.z),
    ).toBeLessThan(0.0001);
    for (const part of model.children) {
      const foundation = part.getObjectByName('terrain-foundation') as THREE.Mesh;
      const position = foundation.geometry.getAttribute('position');
      const bottom = [];
      for (let i = 0; i < position.count; i++) {
        const local = new THREE.Vector3().fromBufferAttribute(position, i);
        const world = foundation.localToWorld(local);
        if (world.y < part.getWorldPosition(new THREE.Vector3()).y - 0.01)
          bottom.push(world.y - terrain(world.x, world.z));
      }
      expect(bottom.length).toBeGreaterThan(0);
      bottom.forEach((delta) => expect(delta).toBeCloseTo(-0.025, 4));
      const shadow = part.getObjectByName('terrain-contact-shadow') as THREE.Mesh;
      const shadowPosition = shadow.geometry.getAttribute('position');
      for (let i = 0; i < shadowPosition.count; i++) {
        const world = shadow.localToWorld(
          new THREE.Vector3().fromBufferAttribute(shadowPosition, i),
        );
        expect(world.y - terrain(world.x, world.z)).toBeCloseTo(0.004, 4);
      }
    }
    expect(Number.isFinite(model.userData.labelHeight)).toBe(true);
  });

  it('keeps the lower pavilion visible in the actual Chang’an terrain without moving the geographic anchor', () => {
    const bytes = readFileSync('public/poetry/geo/terrain/heights.bin');
    const terrain = decodeTerrain(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    );
    const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const x = ((108.9402 - 72.5) / 63.5 - 0.5) * TERRAIN_WIDTH;
    const z = ((merc(54) - merc(34.3416)) / (merc(54) - merc(17.2)) - 0.5) * TERRAIN_DEPTH;
    const anchor = new THREE.Vector3(x, terrain.at(x, z), z);
    const view = changanFocusView(
      anchor,
      anchor.clone().add(new THREE.Vector3(0.7, 0, 0)),
      terrain.at,
    );
    const subject = anchor.clone().add(new THREE.Vector3(0, 0.18, 0));
    for (let i = 1; i < 80; i++) {
      const point = view.camPos.clone().lerp(subject, i / 80);
      expect(point.y - terrain.at(point.x, point.z)).toBeGreaterThan(0.025);
    }
    expect(view.target.x).toBeCloseTo(x + 0.7);
    expect(view.target.z).toBeCloseTo(z);
  });
});
