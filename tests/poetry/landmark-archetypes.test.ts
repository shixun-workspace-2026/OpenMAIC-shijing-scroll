import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  LANDMARK_ARCHETYPES,
  resolveArchetypeLandmarkForPlace,
  seatGlbLandmarkOnTerrain,
} from '@/lib/poetry/landmark-archetypes';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { projectChina } from '@/components/poetry/china-scroll-map';
import { decodeTerrain } from '@/lib/poetry/terrain-height';
import { findPoetItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { resolveMapLandmarkTargets } from '@/lib/poetry/map-landmark-instances';

describe('reusable typed 3D landmark archetypes (pavilion-tower, ferry-pier, city-gate & frontier-pass)', () => {
  it('ships optimized web-ready GLB archetypes under 2.5 MB', () => {
    for (const id of ['pavilion-tower', 'ferry-pier', 'city-gate', 'frontier-pass'] as const) {
      const filePath = `public${LANDMARK_ARCHETYPES[id].glbUrl}`;
      expect(existsSync(filePath)).toBe(true);
      const bytes = statSync(filePath).size;
      expect(bytes).toBeGreaterThan(80_000);
      expect(bytes).toBeLessThan(2_500_000);
    }
  });

  it('maps frontier passes and dynamic 关/塞/隘 names to frontier-pass', () => {
    expect(
      resolveArchetypeLandmarkForPlace({ id: 'yangguan', name: '阳关', lng: 94.07, lat: 39.92 })
        ?.archetype,
    ).toBe('frontier-pass');
    expect(
      mapLandmarkForPlace({ id: 'yumenguan', name: '玉门关', lng: 93.86, lat: 40.35 })?.id,
    ).toBe('yumenguan');
    expect(
      mapLandmarkForPlace({ id: 'shudao-jianmen', name: '蜀道剑门关', lng: 105.56, lat: 32.22 })?.id,
    ).toBe('shudao-jianmen');
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'city:大散关',
        name: '大散关',
        category: 'frontier',
        lng: 107.02,
        lat: 34.27,
      })?.archetype,
    ).toBe('frontier-pass');
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'tongguan',
        name: '潼关',
        category: 'landmark',
        lng: 110.24,
        lat: 34.61,
      })?.archetype,
    ).toBe('frontier-pass');
  });

  it('maps ancient cities and dynamic city searches to city-gate while preserving dedicated Changan', () => {
    expect(
      resolveArchetypeLandmarkForPlace({ id: 'luoyang', name: '洛阳', lng: 112.45, lat: 34.62 })
        ?.archetype,
    ).toBe('city-gate');
    expect(
      mapLandmarkForPlace({ id: 'jinling-nanjing', name: '金陵', lng: 118.79, lat: 32.06 })?.id,
    ).toBe('jinling-nanjing');
    expect(
      mapLandmarkForPlace({ id: 'gusu-suzhou', name: '姑苏', lng: 120.585, lat: 31.299 })?.id,
    ).toBe('gusu-suzhou');
    expect(
      mapLandmarkForPlace({ id: 'guangling-yangzhou', name: '广陵', lng: 119.41, lat: 32.39 })?.id,
    ).toBe('guangling-yangzhou');
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'historical:密州',
        name: '密州',
        category: 'city',
        lng: 119.42,
        lat: 35.99,
      })?.archetype,
    ).toBe('city-gate');
    // Dedicated Changan landmark remains intact
    expect(
      mapLandmarkForPlace({ id: 'changan-xian', name: '长安', lng: 108.94, lat: 34.34 })?.id,
    ).toBe('changan-xian');
  });

  it('maps waterside pavilions, ferries, and dynamic 亭/渡/津/浦 names to ferry-pier', () => {
    expect(
      resolveArchetypeLandmarkForPlace({ id: 'city:瓜洲渡', name: '瓜洲渡', lng: 119.376, lat: 32.253 })
        ?.archetype,
    ).toBe('ferry-pier');
    expect(
      mapLandmarkForPlace({ id: 'dongting-lake', name: '洞庭湖', lng: 112.95, lat: 29.31 })?.id,
    ).toBe('dongting-lake');
    expect(
      mapLandmarkForPlace({ id: 'hangzhou-xihu', name: '杭州西湖', lng: 120.1487, lat: 30.2427 })
        ?.id,
    ).toBe('hangzhou-xihu');
    expect(
      mapLandmarkForPlace({ id: 'qinhuai', name: '秦淮河', lng: 118.7892, lat: 32.0209 })?.id,
    ).toBe('qinhuai');
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'nearby-chuzhou-zuiweng-醉翁亭',
        name: '醉翁亭',
        category: 'landmark',
        lng: 118.3,
        lat: 32.28,
      })?.archetype,
    ).toBe('pavilion-tower');
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'nearby-jiujiang-琵琶亭',
        name: '琵琶亭',
        category: 'landmark',
        lng: 115.99,
        lat: 29.73,
      })?.archetype,
    ).toBe('ferry-pier');

    // Strictly honors exclusion of 鹦鹉洲
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'parrot-islet',
        ancientName: '鹦鹉洲',
        category: 'water',
        lng: 114.27,
        lat: 30.53,
      }),
    ).toBeNull();
  });

  it('maps configured pavilions/towers and dynamic 楼/阁/台 names to pavilion-tower', () => {
    expect(
      mapLandmarkForPlace({ id: 'tengwang-pavilion', name: '滕王阁', lng: 115.881, lat: 28.681 })
        ?.id,
    ).toBe('tengwang-pavilion');
    expect(
      mapLandmarkForPlace({ id: 'guanqu-tower', name: '鹳雀楼', lng: 110.289, lat: 34.864 })?.id,
    ).toBe('guanqu-tower');
    expect(
      mapLandmarkForPlace({ id: 'dongting-yueyang', name: '洞庭湖岳阳楼', lng: 113.095, lat: 29.383 })
        ?.id,
    ).toBe('dongting-yueyang');
    expect(
      mapLandmarkForPlace({ id: 'baidi-city', name: '白帝城', lng: 109.575, lat: 31.044 })?.id,
    ).toBe('baidi-city');

    // Dynamic reusable pavilion fallback for other poetic towers/terraces (e.g. 幽州台 / 凤凰台)
    const dynamic = resolveArchetypeLandmarkForPlace({
      id: 'youzhou-terrace',
      ancientName: '幽州台',
      category: 'landmark',
      lng: 116.4,
      lat: 39.9,
    });
    expect(dynamic?.archetype).toBe('pavilion-tower');

    // Reuse the current pavilion rather than the retired dedicated Yellow Crane Tower asset.
    expect(
      mapLandmarkForPlace({ id: 'yellow-crane-tower', name: '黄鹤楼', lng: 114.302, lat: 30.544 }),
    ).toMatchObject({ id: 'yellow-crane-tower', access: { yaw: -.18 } });
    expect(
      resolveArchetypeLandmarkForPlace({
        id: 'custom-hhl',
        ancientName: '黄鹤楼',
        category: 'landmark',
        lng: 114.302,
        lat: 30.544,
      }),
    ).toMatchObject({ id: 'yellow-crane-tower', archetype: 'pavilion-tower' });
  });

  it('resolves Li Bai numbered itinerary stops and search entries to the same Yellow Crane Tower model', () => {
    const analysis = itineraryToGeographyAnalysis(findPoetItinerary('李白')!);
    const place = analysis.places.find(p => p.ancientName.includes('黄鹤楼'))!;
    const targets = resolveMapLandmarkTargets([place]);
    expect(targets).toHaveLength(1);
    expect(targets[0].landmark.id).toBe('yellow-crane-tower');
    expect(mapLandmarkForPlace({ name: '黄鹤楼', lng: place.lng, lat: place.lat })?.id).toBe(targets[0].landmark.id);
  });

  it('seats a GLB archetype onto sloping terrain and conforms its contact shadow cleanly', () => {
    const group = new THREE.Group();
    group.userData.footprint = { width: 1.5, depth: 1.5 };
    const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.0, 1.5));
    boxMesh.position.set(0, 1.0, 0);
    group.add(boxMesh);

    const shadowGeo = new THREE.PlaneGeometry(2.0, 2.0, 4, 4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMesh = new THREE.Mesh(shadowGeo);
    shadowMesh.userData.terrainShadow = true;
    group.add(shadowMesh);

    const terrain = (x: number, z: number) => 0.5 + x * 0.15 + z * 0.1;
    seatGlbLandmarkOnTerrain(group, 6.0, -4.0, terrain, { scale: 0.34, yaw: -0.25 });

    expect(group.position.x).toBeCloseTo(6.0);
    expect(group.position.z).toBeCloseTo(-4.0);
    expect(group.rotation.y).toBeCloseTo(-0.25);
    expect(group.userData.labelHeight).toBeGreaterThan(group.position.y + 0.6);

    const posAttr = shadowMesh.geometry.getAttribute('position');
    const cos = Math.cos(-0.25);
    const sin = Math.sin(-0.25);
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i) * 0.34;
      const lz = posAttr.getZ(i) * 0.34;
      const wx = 6.0 + lx * cos + lz * sin;
      const wz = -4.0 - lx * sin + lz * cos;
      const worldY = group.position.y + posAttr.getY(i) * 0.34;
      expect(worldY - terrain(wx, wz)).toBeCloseTo(0.006, 4);
    }
  });

  it('stays grounded beside a sharp mountain spike and stretches SlopeStoneSkirt below the lowest bank', () => {
    const group = new THREE.Group();
    group.userData.archetypeId = 'city-gate';
    group.userData.footprint = { width: 1.52, depth: 1.42 };
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 1.4));
    body.position.set(0, 0.95, 0);
    group.add(body);
    const skirtGeo = new THREE.BoxGeometry(1.2, 0.38, 1.1);
    skirtGeo.translate(0, -0.18, 0); // matches Blender-exported y in [-0.37, +0.01]
    const skirt = new THREE.Mesh(skirtGeo);
    skirt.name = 'SlopeStoneSkirt';
    group.add(skirt);

    // River plain at y=0.05 with a steep 1.2-unit mountain ridge touching only one corner
    const riverbankWithSpike = (x: number, z: number) => (z > 0.16 && x > 0.12 ? 1.2 : 0.05);
    seatGlbLandmarkOnTerrain(group, 0, 0, riverbankWithSpike, { scale: 0.34, yaw: 0 });

    // Must remain seated on the riverbank, not lifted toward the 1.2 mountain spike
    expect(group.position.y).toBeLessThan(0.12);

    // On a steep cliff where center is high (0.85) and downhill edge drops to 0.05, skirt must reach below 0.05
    const cliffTerrain = (_x: number, z: number) => (z < -0.1 ? 0.05 : 0.85);
    seatGlbLandmarkOnTerrain(group, 0, 0, cliffTerrain, { scale: 0.34, yaw: 0 });
    group.updateMatrixWorld(true);
    const skirtWorldBox = new THREE.Box3().setFromObject(skirt);
    expect(skirtWorldBox.min.y).toBeLessThan(0.05);
    expect(skirtWorldBox.max.y).toBeCloseTo(group.position.y + 0.01 * 0.34, 3);
  });

  it('seats Xunyang city-gate at original scale on real SRTM terrain without Lushan mountain intrusion', () => {
    const heights = readFileSync('public/poetry/geo/terrain/heights.bin');
    const dem = decodeTerrain(Uint8Array.from(heights).buffer);
    const [px, py] = projectChina(116.0, 29.71);
    const wx = (px - 500) * 0.085;
    const wz = (py - 380) * 0.085;
    const group = new THREE.Group();
    group.userData.archetypeId = 'city-gate';
    group.userData.footprint = { width: 1.52, depth: 1.42 };
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 1.4));
    body.position.set(0, 0.95, 0);
    group.add(body);
    const scale = LANDMARK_ARCHETYPES['city-gate'].defaultScale;
    seatGlbLandmarkOnTerrain(group, wx, wz, dem.at, { scale, yaw: -0.2 });

    let maxPeak = -Infinity;
    const cos = Math.cos(-0.2);
    const sin = Math.sin(-0.2);
    for (let ix = -4; ix <= 4; ix++) {
      for (let iz = -4; iz <= 4; iz++) {
        const lx = (ix / 8) * 1.52 * scale;
        const lz = (iz / 8) * 1.42 * scale;
        const h = dem.at(group.position.x + lx * cos + lz * sin, group.position.z - lx * sin + lz * cos);
        if (h > maxPeak) maxPeak = h;
      }
    }
    expect(maxPeak - group.position.y).toBeLessThan(0.1);
  });
});
