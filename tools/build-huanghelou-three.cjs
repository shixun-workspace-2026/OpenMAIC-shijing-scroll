const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');

const out = path.resolve(__dirname, '..', 'public', 'poetry', 'landmarks', 'huanghelou-v1.json');
const root = new THREE.Group();
root.name = 'huanghelou-tower-v1';
root.userData.schema = 1;
const part = new THREE.Group();
part.name = 'huanghelou-landmark';
part.userData.terrainPart = { x: 0, z: 0, width: 3.35, depth: 2.45 };
root.add(part);

const mats = {
  stone: new THREE.MeshLambertMaterial({ color: 0x705033, side: THREE.DoubleSide }),
  stoneLight: new THREE.MeshLambertMaterial({ color: 0xa38455, side: THREE.DoubleSide }),
  red: new THREE.MeshLambertMaterial({ color: 0x9d2d19, side: THREE.DoubleSide }),
  redDark: new THREE.MeshLambertMaterial({ color: 0x4c160c, side: THREE.DoubleSide }),
  roof: new THREE.MeshLambertMaterial({ color: 0x4d6c6d, side: THREE.DoubleSide }),
  roofEdge: new THREE.MeshLambertMaterial({ color: 0x263f42, side: THREE.DoubleSide }),
  wall: new THREE.MeshLambertMaterial({ color: 0xd19a5c, side: THREE.DoubleSide }),
  gold: new THREE.MeshLambertMaterial({ color: 0xb86e1f, side: THREE.DoubleSide }),
};

function box(name, [x, y, z], [w, h, d], mat, userData) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.name = name;
  mesh.position.set(x, y, z);
  if (userData) Object.assign(mesh.userData, userData);
  part.add(mesh);
  return mesh;
}

function roof(name, y, width, depth, rise, mat) {
  const hw = width / 2, hd = depth / 2, top = Math.min(width, depth) * 0.18;
  const verts = [
    [-hw, y, -hd], [hw, y, -hd], [hw, y, hd], [-hw, y, hd],
    [-top / 2, y + rise, -top / 2], [top / 2, y + rise, -top / 2],
    [top / 2, y + rise, top / 2], [-top / 2, y + rise, top / 2],
  ];
  const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];
  const positions = [];
  for (const face of faces) {
    const triangles = [[face[0], face[1], face[2]], [face[0], face[2], face[3]]];
    for (const triangle of triangles) for (const i of triangle) positions.push(...verts[i]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = name;
  part.add(mesh);
  return mesh;
}

function rail(name, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  const mesh = box(name + ' rail', [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], [len, 0.07, 0.07], mats.redDark);
  mesh.rotation.y = Math.atan2(dz, dx);
  for (const [p, suffix] of [[a, 'a'], [b, 'b']]) box(name + ' post ' + suffix, [p[0], p[1] - 0.20, p[2]], [0.075, 0.48, 0.075], mats.red);
}

function level(index, y, width, depth, roofY, roofRise) {
  box(`level ${index} body`, [0, y + 0.60, 0], [width * 0.78, 0.78, depth * 0.78], mats.wall);
  box(`level ${index} front facade`, [0, y + 0.60, -depth * 0.43], [width * 0.68, 0.72, 0.08], mats.wall);
  box(`level ${index} rear facade`, [0, y + 0.60, depth * 0.43], [width * 0.68, 0.72, 0.08], mats.wall);
  box(`level ${index} left facade`, [-width * 0.43, y + 0.60, 0], [0.08, 0.72, depth * 0.68], mats.wall);
  box(`level ${index} right facade`, [width * 0.43, y + 0.60, 0], [0.08, 0.72, depth * 0.68], mats.wall);
  box(`level ${index} front window`, [0, y + 0.70, -depth * 0.405], [width * 0.48, 0.38, 0.035], mats.redDark);
  box(`level ${index} front window light`, [0, y + 0.70, -depth * 0.428], [width * 0.34, 0.23, 0.018], mats.gold);
  const px = width * 0.40, pz = depth * 0.40;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(`level ${index} pillar`, [sx * px, y + 0.56, sz * pz], [0.14, 1.12, 0.14], mats.red);
  box(`level ${index} wall band`, [0, y + 0.18, 0], [width * 0.82, 0.23, depth * 0.82], mats.wall);
  rail(`level ${index} front left`, [-px, y + 0.39, -pz], [-0.10, y + 0.39, -pz]);
  rail(`level ${index} front right`, [0.10, y + 0.39, -pz], [px, y + 0.39, -pz]);
  rail(`level ${index} rear`, [-px, y + 0.39, pz], [px, y + 0.39, pz]);
  rail(`level ${index} left`, [-px, y + 0.39, -pz], [-px, y + 0.39, pz]);
  rail(`level ${index} right`, [px, y + 0.39, -pz], [px, y + 0.39, pz]);
  roof(`level ${index} roof`, roofY, width * 0.92, depth * 0.92, roofRise, mats.roof);
  box(`level ${index} eave trim front`, [0, roofY - 0.08, -depth * 0.49], [width * 0.88, 0.10, 0.08], mats.roofEdge);
  box(`level ${index} eave trim rear`, [0, roofY - 0.08, depth * 0.49], [width * 0.88, 0.10, 0.08], mats.roofEdge);
}

box('terrain foundation', [0, 0.12, 0], [3.35, 0.24, 2.45], mats.stone, { terrainFoundation: true });
box('stone plinth', [0, 0.37, 0], [2.95, 0.28, 2.18], mats.stoneLight);
for (let i = 0; i < 3; i++) box(`front stair ${i}`, [0, 0.30 + i * 0.10, -1.42 - i * 0.15], [0.72 + i * 0.12, 0.10, 0.30], mats.stoneLight);
level(1, 0.53, 2.70, 2.00, 1.58, 0.34);
level(2, 1.80, 2.28, 1.70, 2.82, 0.30);
level(3, 3.00, 1.88, 1.42, 4.00, 0.27);
for (const sx of [-1, 1]) for (const sz of [-1, 1])
  box('continuous corner pillar', [sx * 0.98, 2.35, sz * 0.71], [0.24, 4.30, 0.24], mats.red);
box('top finial stem', [0, 4.48, 0], [0.13, 0.48, 0.13], mats.redDark);
const finial = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.30, 8), mats.gold);
finial.name = 'top finial cap'; finial.position.set(0, 4.88, 0); part.add(finial);
box('front plaque', [0, 3.62, -0.77], [0.82, 0.28, 0.055], mats.redDark);
box('front plaque inset', [0, 3.62, -0.805], [0.60, 0.17, 0.02], mats.gold);

// The map camera is intentionally pitched down. Stretch the vertical axis so
// each story remains legible from that oblique view while the footprint stays
// compact enough for neighboring landmarks.
const heightStretch = 1.45;
part.traverse(object => {
  if (!object.isMesh) return;
  object.position.y *= heightStretch;
  object.scale.y *= heightStretch;
});

fs.mkdirSync(path.dirname(out), { recursive: true });
root.updateMatrixWorld(true);
fs.writeFileSync(out, JSON.stringify(root.toJSON()));
console.log(`wrote ${out}`);
