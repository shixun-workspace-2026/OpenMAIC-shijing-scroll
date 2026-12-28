import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { mapLandmarkFocusView, mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { landmarkFocusView } from '@/lib/poetry/landmark-model';
import { applyCameraViewportOffset } from '@/lib/poetry/map-camera';
import { LANDMARK_PLACEMENTS } from '@/lib/poetry/landmark-archetypes';

it('aligns every registered building camera with the seated model facade', () => {
  for (const placement of LANDMARK_PLACEMENTS) {
    const place = { id: placement.id, lng: 112, lat: 30 };
    const landmark = mapLandmarkForPlace(place)!;
    const model = new THREE.Group();
    landmark.seat(model, 0, 0, () => 0);
    const anchor = new THREE.Vector3();
    const bounds = new THREE.Box3(new THREE.Vector3(-.3, 0, -.3), new THREE.Vector3(.3, .6, .3));
    for (const framing of [undefined, { bounds, aspect: 1.5 }]) {
      const view = mapLandmarkFocusView(place, anchor, anchor, () => 0, framing);
      const localDirection = view.camPos.clone().sub(view.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), -model.rotation.y);
      const relativeBearing = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(localDirection.x, localDirection.z)));
      expect(relativeBearing, placement.id).toBeLessThanOrEqual(18.01);
      const maxElevation = placement.archetype === 'lake-pond' ? 50 : 30;
      expect(THREE.MathUtils.radToDeg(Math.asin(localDirection.y / localDirection.length())), placement.id).toBeLessThanOrEqual(maxElevation + .01);
    }
  }
});

it.each([
  { name: '杭州', category: 'city' },
  { name: '临江阁', category: 'landmark' },
  { name: '新渡', category: 'landmark' },
  { name: '潼关', category: 'frontier' },
  { name: '万里桥', category: 'landmark' },
] as const)('aligns dynamic $name fallback cameras with their actual seating rotation', place => {
  const candidate = { ...place, lng: 112, lat: 30 };
  const landmark = mapLandmarkForPlace(candidate)!;
  const model = new THREE.Group();
  landmark.seat(model, 0, 0, () => 0);
  const view = mapLandmarkFocusView(candidate, new THREE.Vector3(), new THREE.Vector3(), () => 0);
  const direction = view.camPos.clone().sub(view.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), -model.rotation.y);
  expect(Math.abs(THREE.MathUtils.radToDeg(Math.atan2(direction.x, direction.z)))).toBeLessThanOrEqual(18.01);
});

const projectedSize = (bounds: THREE.Box3, view: ReturnType<typeof mapLandmarkFocusView>, aspect = 1.5, occluded = .3, vertices?: THREE.Vector3[]) => {
  const camera = new THREE.PerspectiveCamera(40, aspect, .12, 2000);
  camera.position.copy(view.camPos); camera.lookAt(view.target);
  applyCameraViewportOffset(camera, 800 * aspect, 800, occluded);
  camera.updateMatrixWorld(true);
  const points: THREE.Vector3[] = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y])
    for (const z of [bounds.min.z, bounds.max.z]) points.push(new THREE.Vector3(x, y, z).project(camera));
  if (vertices) points.splice(0, points.length, ...vertices.map(p => p.clone().project(camera)));
  return {
    height: (Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y))) / 2,
    width: (Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x))) / (2 * (1 - occluded)),
    centre: bounds.getCenter(new THREE.Vector3()).project(camera),
  };
};

it('makes the shipped ferry-pier silhouette readable rather than fitting its empty bounding-box corners', () => {
  const bytes = readFileSync('public/poetry/landmarks/archetypes/ferry-pier.glb');
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as {
    scene?: number; scenes: { nodes: number[] }[];
    nodes: { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number; children?: number[] }[];
    meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    accessors: { bufferView: number; byteOffset?: number; count: number }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
  };
  const points: THREE.Vector3[] = [];
  const walk = (index: number, parent: THREE.Matrix4) => {
    const node = gltf.nodes[index];
    const matrix = parent.clone().multiply(node.matrix ? new THREE.Matrix4().fromArray(node.matrix) : new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(node.translation ?? [0, 0, 0]),
      new THREE.Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
      new THREE.Vector3().fromArray(node.scale ?? [1, 1, 1]),
    ));
    if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
      const accessor = gltf.accessors[primitive.attributes.POSITION], view = gltf.bufferViews[accessor.bufferView];
      const start = 28 + jsonLength + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      for (let i = 0; i < accessor.count; i++) {
        const offset = start + i * (view.byteStride ?? 12);
        points.push(new THREE.Vector3(bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4), bytes.readFloatLE(offset + 8)).applyMatrix4(matrix));
      }
    }
    for (const child of node.children ?? []) walk(child, matrix);
  };
  for (const node of gltf.scenes[gltf.scene ?? 0].nodes) walk(node, new THREE.Matrix4());
  const place = { id: 'caishi-niuzhu', name: '采石矶', lng: 118.4608, lat: 31.6634 };
  const model = new THREE.Group();
  model.userData.footprint = { width: 1.48, depth: 1.4 };
  model.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points)));
  mapLandmarkForPlace(place)!.seat(model, 0, 0, () => 0);
  const worldPoints = points.map(p => p.clone().applyMatrix4(model.matrixWorld));
  const bounds = new THREE.Box3().setFromPoints(worldPoints), anchor = new THREE.Vector3();
  const view = mapLandmarkFocusView(place, anchor, anchor, () => 0, { bounds, points: worldPoints, aspect: 1.5, rightOccludedRatio: .3 });
  const projected = projectedSize(bounds, view, 1.5, .3, worldPoints);
  expect(projected.height).toBeGreaterThanOrEqual(.25);
  expect(projected.height).toBeLessThanOrEqual(.35);
});

it.each([1, 2])('frames the small Caishi model and larger architecture at a readable size (scale=%s)', scale => {
  // Seated ferry-pier GLB dimensions, including its stairs and roof overhangs.
  const bounds = new THREE.Box3(new THREE.Vector3(-.325, .01, -.338), new THREE.Vector3(.325, .586, .338));
  bounds.min.multiplyScalar(scale); bounds.max.multiplyScalar(scale);
  const anchor = new THREE.Vector3();
  const view = mapLandmarkFocusView({ id: 'caishi-niuzhu', name: '采石矶' }, anchor, anchor, () => 0,
    { bounds, aspect: 1.5, fovDeg: 40, rightOccludedRatio: .3 });
  const projected = projectedSize(bounds, view);
  expect(projected.height).toBeGreaterThanOrEqual(.25);
  expect(projected.height).toBeLessThanOrEqual(.35);
  expect(projected.centre.x).toBeCloseTo(-.3);
  expect(projected.centre.y).toBeCloseTo(0);
});

it('keeps a wide bridge inside a narrow unobstructed viewport', () => {
  const bounds = new THREE.Box3(new THREE.Vector3(-1.2, .03, -.3), new THREE.Vector3(1.2, .6, .3));
  const anchor = new THREE.Vector3();
  const view = mapLandmarkFocusView({ id: 'fengqiao', name: '枫桥' }, anchor, anchor, () => 0,
    { bounds, aspect: .8, fovDeg: 40, rightOccludedRatio: .4 });
  const projected = projectedSize(bounds, view, .8, .4);
  expect(projected.width).toBeLessThanOrEqual(.65);
  expect(projected.centre.x).toBeCloseTo(-.4);
  expect(projected.centre.y).toBeCloseTo(0);
});

it('shows the Hanshan facade with a lower angle aligned to the temple entrance', () => {
  const anchor = new THREE.Vector3(0, 0, 0);
  const { camPos, target } = mapLandmarkFocusView(
    { id: 'hanshan-temple', lng: 120.5683, lat: 31.3112 }, anchor, anchor, () => 0,
  );
  const offset = camPos.clone().sub(target);
  expect(Math.atan2(offset.x, offset.z)).toBeCloseTo(-.18);
  expect(THREE.MathUtils.radToDeg(Math.asin(offset.y / offset.length()))).toBeCloseTo(26);
});

it('raises a preferred low view if foreground terrain blocks the temple', () => {
  const anchor = new THREE.Vector3();
  const terrain = (_x: number, z: number) => z > 2 && z < 4 ? 4 : 0;
  const view = landmarkFocusView(anchor, anchor, terrain, 7.5, -.18, 26);
  const direction = view.camPos.clone().sub(view.target);
  expect(THREE.MathUtils.radToDeg(Math.asin(direction.y / direction.length()))).toBeGreaterThan(26);
});

it('retains the standard view for landmarks without a custom elevation', () => {
  const anchor = new THREE.Vector3();
  const view = landmarkFocusView(anchor, anchor, () => 0, 8, 0);
  const offset = view.camPos.clone().sub(view.target);
  expect(THREE.MathUtils.radToDeg(Math.asin(offset.y / offset.length()))).toBeCloseTo(38);
});
