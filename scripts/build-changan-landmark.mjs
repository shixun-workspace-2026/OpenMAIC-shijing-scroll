// A single symbolic Tang-style pavilion for the existing Chang'an map anchor.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const root = new THREE.Group();
root.name = 'changan-single-pavilion-v3';
root.userData.schema = 3;
const colors = {
  earth: 0xaa9874,
  plaster: 0xc6b99b,
  roof: 0x627064,
  edge: 0x7c8573,
  red: 0x896451,
  dark: 0x3d4940,
};
const materials = Object.fromEntries(
  Object.entries(colors).map(([name, color]) => [
    name,
    new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }),
  ]),
);
let part;
function box(w, h, d, x, y, z, material = 'plaster') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materials[material]);
  mesh.position.set(x, y, z);
  part.add(mesh);
}
function roof(w, d, h, y) {
  const rings = [
    { w, d, y: 0.05 },
    { w: w * 0.86, d: d * 0.82, y: 0.11 },
    { w: w * 0.54, d: d * 0.13, y: h },
  ];
  const vertices = [];
  for (const ring of rings)
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      vertices.push((x * ring.w) / 2, y + ring.y, (z * ring.d) / 2);
  const indices = [];
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      indices.push(
        r * 4 + i,
        (r + 1) * 4 + j,
        r * 4 + j,
        r * 4 + i,
        (r + 1) * 4 + i,
        (r + 1) * 4 + j,
      );
    }
  indices.push(8, 10, 9, 8, 11, 10);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  part.add(new THREE.Mesh(geometry, materials.roof));
  box(w, 0.055, d, 0, y + 0.025, 0, 'edge');
  box(w * 0.57, 0.05, 0.065, 0, y + h + 0.02, 0, 'edge');
}
function start(name, x, z, width, depth) {
  part = new THREE.Group();
  part.name = name;
  part.position.set(x, 0, z);
  part.userData.terrainPart = { x, z, width, depth };
  root.add(part);
}
function finish() {
  part.updateMatrix();
  const batches = new Map();
  for (const mesh of [...part.children]) {
    mesh.updateMatrix();
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrix);
    geometry.deleteAttribute('uv');
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material).push(geometry);
    mesh.geometry.dispose();
  }
  part.clear();
  for (const [material, geometries] of batches) {
    part.add(new THREE.Mesh(mergeGeometries(geometries, false), material));
    geometries.forEach((geometry) => geometry.dispose());
  }
  // This is a buried building foundation, not a shared platform. Its lower edge follows terrain.
  const { width, depth } = part.userData.terrainPart;
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.08, depth, 6, 1, 4),
    materials.earth,
  );
  foundation.position.y = -0.04;
  foundation.name = 'terrain-foundation';
  foundation.userData.terrainFoundation = true;
  part.add(foundation);
}

start('changan-pavilion', 0, 0, 1.94, 1.24);
// Compact masonry foot and two readable storeys; no city wall or exhibition plinth.
box(1.94, 0.14, 1.24, 0, 0.07, 0, 'earth');
box(1.66, 1.20, 1.02, 0, 0.74, 0);
for (const x of [-0.83, -0.42, 0.42, 0.83]) box(0.075, 1.28, 0.075, x, 0.78, 0.56, 'red');
box(0.4, 0.9, 0.025, 0, 0.59, 0.525, 'dark');
for (const x of [-0.58, 0.58]) box(0.22, 0.38, 0.025, x, 0.86, 0.525, 'dark');
roof(2.58, 1.81, 0.37, 1.40);
box(1.43, 0.86, 0.88, 0, 2.24, 0);
for (const x of [-0.72, -0.24, 0.24, 0.72]) box(0.065, 0.92, 0.065, x, 2.26, 0.48, 'red');
for (const x of [-0.47, 0, 0.47]) box(0.25, 0.41, 0.025, x, 2.29, 0.455, 'dark');
roof(2.18, 1.51, 0.49, 2.77);
finish();
const out = fileURLToPath(new URL('../public/poetry/landmarks/changan-v3.json', import.meta.url));
fs.writeFileSync(out, JSON.stringify(root.toJSON()));
console.log(`Saved ${root.children.length} terrain-mounted parts to ${out}`);
