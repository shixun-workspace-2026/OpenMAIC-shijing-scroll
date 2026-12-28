import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { LANDMARK_ARCHETYPES, resolveArchetypeLandmarkForPlace, seatGlbLandmarkOnTerrain } from '@/lib/poetry/landmark-archetypes';
import { mapLandmarkForPlace, mapLandmarkFocusView } from '@/lib/poetry/map-landmarks';

it.each(['mountain-peak', 'lake-pond'] as const)('ships optimized %s geometry without a building foundation', id => {
  const path = `public${LANDMARK_ARCHETYPES[id].glbUrl}`;
  expect(statSync(path).size).toBeLessThan(2_500_000);
  const bytes = readFileSync(path);
  const data = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  expect(bytes.readUInt32LE(0)).toBe(0x46546c67);
  expect(data.nodes.some((n: { name?: string }) => n.name === 'SlopeStoneSkirt')).toBe(false);
  expect(data.extensionsRequired ?? []).not.toContain('KHR_draco_mesh_compression');
  const triangles = data.meshes.flatMap((m: { primitives: { indices: number }[] }) => m.primitives)
    .reduce((n: number, p: { indices: number }) => n + data.accessors[p.indices].count / 3, 0);
  expect(triangles).toBeGreaterThan(20_000);
  expect(triangles).toBeLessThanOrEqual(30_000);
});

it('covers physical mountains and water sites while preserving cities, gorges and ferry sites', () => {
  for (const name of ['泰山', '庐山', '峨眉山', '华山', '敬亭山', '巴峡', '巫峡', '巫山三峡', '阴山', '天山', '轮台天山', '祁连山', '贺兰山', '赤壁'])
    expect(mapLandmarkForPlace({ name, lng: 117, lat: 32 })?.archetype, name).toBe('mountain-peak');
  expect(mapLandmarkForPlace({ name: '阴山', category: 'frontier', lng: 110.8, lat: 41.0 })?.archetype).toBe('mountain-peak');
  expect(mapLandmarkForPlace({ name: '玉门关', category: 'frontier', lng: 93.86, lat: 40.35 })?.archetype).toBe('frontier-pass');
  for (const name of ['甘露寺', '慈恩寺', '大雁塔', '灵隐寺'])
    expect(mapLandmarkForPlace({ name, category: 'landmark', lng: 118, lat: 32 })?.archetype, name).toBe('temple-bell');
  for (const name of ['京口', '凉州', '白帝城', '石头城', '冶城'])
    expect(mapLandmarkForPlace({ name, category: 'landmark', lng: 118, lat: 32 })?.archetype, name).toBe('city-gate');
  for (const name of ['兰亭', '醉翁亭'])
    expect(mapLandmarkForPlace({ name, category: 'landmark', lng: 118, lat: 32 })?.archetype, name).toBe('pavilion-tower');
  for (const name of ['西湖', '洞庭湖', '太湖', '桃花潭', '秦淮河', '秦淮', '十里秦淮', '漓江', '潇水', '愚溪', '柳江', '长江', '黄河', '汾河'])
    expect(resolveArchetypeLandmarkForPlace({ name, lng: 117, lat: 32 })?.archetype, name).toBe('lake-pond');
  for (const name of ['剑外', '蓟北'])
    expect(['mountain-peak', 'lake-pond'], name).not.toContain(resolveArchetypeLandmarkForPlace({ name, category: 'water', lng: 117, lat: 32 })?.archetype);
  expect(mapLandmarkForPlace({ name: '湖州', category: 'city', lng: 120, lat: 31 })?.archetype).toBe('city-gate');
  for (const name of ['瓜洲渡', '桃叶渡', '采石矶'])
    expect(mapLandmarkForPlace({ name, lng: 118, lat: 32 })?.archetype, name).toBe('ferry-pier');
  expect(mapLandmarkForPlace({ name: '黄鹤楼', lng: 114.302, lat: 30.544 })?.archetype).toBe('pavilion-tower');
});

it('conforms mountain rock feet through nested transforms without moving the summit anchor or accumulating deformation', () => {
  const root = new THREE.Group(); root.userData.archetypeId = 'mountain-peak';
  const nested = new THREE.Group(); nested.rotation.x = -Math.PI / 2; root.add(nested);
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-.6, 0, 0), new THREE.Vector3(.6, 0, 0), new THREE.Vector3(0, 0, 1),
  ]);
  const mesh = new THREE.Mesh(geometry); nested.add(mesh);
  const terrain = (x: number, z: number) => .8 + x * .2 + z * .1;
  seatGlbLandmarkOnTerrain(root, 2, 3, terrain, { scale: .65, yaw: -.18 });
  expect(root.position.x).toBe(2); expect(root.position.z).toBe(3);
  const points = geometry.getAttribute('position');
  for (const i of [0, 1]) {
    const p = new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
    expect(p.y).toBeCloseTo(terrain(p.x, p.z) - .008);
  }
  const first = Array.from(points.array);
  seatGlbLandmarkOnTerrain(root, 2, 3, terrain, { scale: .65, yaw: -.18 });
  expect(Array.from(points.array)).toEqual(first);
  expect(points.getZ(2)).toBeCloseTo(1);
});

it('keeps pond water level and uses separate mountain and lake inspection angles', () => {
  const root = new THREE.Group(); root.userData.archetypeId = 'lake-pond';
  const geometry = new THREE.PlaneGeometry(1.85, 1.77); geometry.rotateX(-Math.PI / 2);
  root.add(new THREE.Mesh(geometry));
  seatGlbLandmarkOnTerrain(root, 2, 3, (x, z) => x * .5 + z * .2, { scale: .65 });
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) expect(positions.getY(i)).toBeCloseTo(0);
  for (const [name, angle] of [['西湖', 50], ['泰山', 34]] as const) {
    const view = mapLandmarkFocusView({ name, lng: 117, lat: 32 }, new THREE.Vector3(), new THREE.Vector3(), () => 0);
    const direction = view.camPos.sub(view.target);
    expect(THREE.MathUtils.radToDeg(Math.asin(direction.y / direction.length()))).toBeCloseTo(angle);
  }
});
