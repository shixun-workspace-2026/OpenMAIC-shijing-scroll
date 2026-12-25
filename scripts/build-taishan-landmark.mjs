// Compact symbolic Tai Mountain peak and South Heaven Gate, based on the concept sheet.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const root = new THREE.Group();
root.name = 'taishan-peak-gate-v1';
root.userData.schema = 1;
root.userData.symbolicLandmark = true;
const part = new THREE.Group();
part.name = 'taishan-peak-gate';
part.userData.terrainPart = { x: 0, z: 0, width: 3.20, depth: 2.50 };
root.add(part);
const colors = {
  rock: 0x657d7b, rockLight: 0x80958b, rockDark: 0x405c5d,
  step: 0xb8b7a2, gate: 0x965946, gateDark: 0x4c5960, roof: 0x60766d,
  pine: 0x3d6649, trunk: 0x614535, ground: 0xaab09a,
};
const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [
  name, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }),
]));
function mesh(geometry, material, x = 0, y = 0, z = 0, parent = part) {
  const object = new THREE.Mesh(geometry, materials[material]);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}
function box(w, h, d, x, y, z, material = 'rock') {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}
function roof(w, d, h, y, z = 0) {
  const rings = [
    { w, d, y: 0.08 },
    { w: w * 0.82, d: d * 0.78, y: 0.04 },
    { w: w * 0.48, d: d * 0.14, y: h },
  ];
  const vertices = [], indices = [];
  for (const ring of rings)
    for (const [x, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      vertices.push(x * ring.w / 2, y + ring.y, z + dz * ring.d / 2);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    indices.push(r * 4 + i, (r + 1) * 4 + j, r * 4 + j, r * 4 + i, (r + 1) * 4 + i, (r + 1) * 4 + j);
  }
  indices.push(8, 10, 9, 8, 11, 10);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(geometry, 'roof');
}
function rock(w, h, d, x, y, z, material = 'rock') {
  const object = mesh(new THREE.ConeGeometry(Math.max(w, d) * .58, h, 6, 1), material, x, y + h / 2, z);
  object.scale.z = d / Math.max(w, d);
  object.rotation.y = (x * 1.7 + z * .8) % Math.PI;
  return object;
}
function pine(x, y, z, scale) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  part.add(group);
  const trunk = mesh(new THREE.CylinderGeometry(.045, .065, .55, 6), 'trunk', 0, .275, 0, group);
  trunk.rotation.z = -.06;
  for (const [yy, r] of [[.44, .24], [.68, .20], [.88, .14]])
    mesh(new THREE.ConeGeometry(r, .32, 6), 'pine', 0, yy, 0, group);
}

// A thin irregular footprint lets the DEM remain the dominant landform.
mesh(new THREE.CylinderGeometry(1.65, 1.72, .10, 7), 'ground', 0, .05, 0);
rock(1.50, .72, 1.25, 0, .10, .02, 'rockDark');
rock(1.20, 1.05, 1.02, -.58, .12, -.20, 'rock');
rock(1.22, 1.28, .98, .58, .12, -.18, 'rockLight');
rock(.98, 1.62, .86, 0, .12, -.48, 'rock');
rock(.70, 1.20, .70, -.72, .12, .52, 'rockDark');
rock(.64, 1.05, .63, .76, .12, .48, 'rockLight');

// A narrow climb is the landmark's readable foreground line.
const stairCount = 18;
for (let i = 0; i < stairCount; i++) {
  const t = i / stairCount;
  const y = .22 + t * 1.40;
  const z = .92 - t * 1.36;
  box(.34 + t * .08, .045, .12, 0, y, z, 'step');
}
for (const side of [-1, 1]) {
  for (let i = 2; i < stairCount; i += 3) {
    const t = i / stairCount;
    box(.045, .12, .045, side * (.23 + t * .03), .28 + t * 1.4, .92 - t * 1.36, 'step');
  }
}

// Small South Heaven Gate at the summit, deliberately subordinate to the rock.
const gateZ = -.83;
for (const x of [-.38, .38]) {
  box(.13, .78, .13, x, 1.88, gateZ, 'gate');
  box(.19, .10, .19, x, 1.51, gateZ, 'step');
}
box(1.00, .12, .14, 0, 2.27, gateZ, 'gateDark');
box(.82, .09, .10, 0, 2.37, gateZ, 'gateDark');
roof(1.14, .52, .24, 2.43, gateZ);
for (const x of [-.50, .50]) box(.05, .18, .05, x, 2.50, gateZ, 'roof');
for (const side of [-1, 1]) {
  box(.06, .34, .06, side * .52, 1.88, gateZ, 'gateDark');
  box(.06, .34, .06, side * .52, 2.08, gateZ, 'gateDark');
}

pine(-.92, .12, .44, .48);
pine(.94, .12, .36, .52);
pine(-.82, .12, -.62, .38);

const batches = new Map();
for (const object of [...part.children]) {
  if (!(object instanceof THREE.Mesh)) continue;
  object.updateMatrix();
  const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
  geometry.applyMatrix4(object.matrix);
  geometry.deleteAttribute('uv');
  if (!batches.has(object.material)) batches.set(object.material, []);
  batches.get(object.material).push(geometry);
  part.remove(object);
  object.geometry.dispose();
}
for (const [material, geometries] of batches) {
  part.add(new THREE.Mesh(mergeGeometries(geometries, false), material));
  geometries.forEach(geometry => geometry.dispose());
}
const foundation = mesh(new THREE.BoxGeometry(3.20, .08, 2.50, 8, 1, 6), 'ground', 0, -.04, 0);
foundation.name = 'terrain-foundation';
foundation.userData.terrainFoundation = true;
root.updateMatrixWorld(true);
const out = fileURLToPath(new URL('../public/poetry/landmarks/taishan-v1.json', import.meta.url));
fs.writeFileSync(out, JSON.stringify(root.toJSON()));
console.log(`Saved Tai Mountain peak landmark (${fs.statSync(out).size} bytes)`);
