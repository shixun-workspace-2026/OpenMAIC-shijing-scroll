// Symbolic bell pavilion based on design/landmarks/hanshan-temple-v1, not a surveyed replica.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const root = new THREE.Group();
root.name = 'hanshan-bell-pavilion-v1';
root.userData.schema = 1;
root.userData.symbolicLandmark = true;
const part = new THREE.Group();
part.name = 'hanshan-bell-pavilion';
part.userData.terrainPart = { x: 0, z: 0, width: 2.24, depth: 1.86 };
root.add(part);
const colors = {
  roof: 0x62786e, edge: 0x839084, wood: 0x654b3b, ochre: 0xc9a45e,
  stone: 0xb1ad97, bell: 0xb08c4d, bellDark: 0x4e4932,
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
function box(w, h, d, x, y, z, material = 'wood') {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}
function bar(a, b, radius, material = 'wood', parent = part) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const axis = end.clone().sub(start);
  const object = mesh(new THREE.CylinderGeometry(radius, radius, axis.length(), 8), material, 0, 0, 0, parent);
  object.position.copy(start.add(end).multiplyScalar(0.5));
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
}
function roof(w, d, h, y) {
  // Raised corners, concave slopes and a short horizontal ridge remain readable at map scale.
  const rings = [
    { w, d, y: 0.1 },
    { w: w * 0.83, d: d * 0.82, y: 0.045 },
    { w: w * 0.49, d: d * 0.16, y: h },
  ];
  const vertices = [], indices = [];
  for (const ring of rings)
    for (const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]])
      vertices.push(x * ring.w / 2, y + ring.y, z * ring.d / 2);
  for (let r=0;r<2;r++) for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    indices.push(r*4+i,(r+1)*4+j,r*4+j,r*4+i,(r+1)*4+i,(r+1)*4+j);
  }
  indices.push(8,10,9,8,11,10);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(geometry,'roof');
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    bar(vertices.slice(i*3,i*3+3),vertices.slice(j*3,j*3+3),0.027,'edge');
  }
  box(w*.52,.06,.075,0,y+h+.025,0,'edge');
  for(const s of [-1,1])
    bar([s*w*.245,y+h+.03,0],[s*w*.29,y+h+.17,0],.033,'edge');
}

// Thin architectural footing and three entrance steps; no exhibition plinth.
box(2.20,.12,1.64,0,.06,-.06,'stone');
for(let i=0;i<3;i++) box(.86,.04*(3-i),.16,0,.02*(3-i),.83+i*.14,'stone');
// Rear wall is recessed: the front and both sides keep the bell visible.
box(1.65,1.35,.10,0,.805,-.62,'ochre');
box(1.72,.18,.14,0,.21,-.61,'stone');
for(const x of [-.83,.83]) for(const z of [-.61,.61]) {
  mesh(new THREE.CylinderGeometry(.066,.079,1.51,10),'wood',x,.875,z);
  mesh(new THREE.CylinderGeometry(.10,.12,.08,10),'stone',x,.16,z);
}
for(const z of [-.61,.61]) box(1.92,.15,.14,0,1.60,z);
for(const x of [-.83,.83]) box(.14,.15,1.36,x,1.60,0);
// Small knee braces, with enough open space around the bell silhouette.
for(const x of [-.83,.83]) for(const z of [-.61,.61]) {
  const sign=Math.sign(x);
  bar([x,1.23,z],[x-sign*.28,1.54,z],.037);
}
roof(2.72,2.12,.40,1.65);
// Open bell chamber: a visible crossbeam keeps the suspension legible from the map camera.
box(1.48,.14,1.08,0,2.18,0);
for(const z of [-.55,.55]) for(let i=-5;i<=5;i++)
  box(.025,.14,.018,i*.12,2.18,z,'edge');
roof(2.12,1.66,.64,2.31);

// Hollow flared copper bell. Kept a separate named mesh for inspection and later reuse.
const bellGroup = new THREE.Group();
bellGroup.name='bell-assembly';
part.add(bellGroup);
const bellY = .52;
const bellZ = .52;
const profile = [[.37,0],[.43,.04],[.45,.12],[.39,.18],[.33,.50],[.27,.72],[.19,.82],[.08,.86]]
  .map(([r,y])=>new THREE.Vector2(r,y));
const bell=mesh(new THREE.LatheGeometry(profile,24),'bell',0,bellY,bellZ,bellGroup);
bell.name='visible-bronze-bell';
bell.userData.keepSeparate=true;
for(const [y,r] of [[.04,.423],[.16,.374],[.51,.287],[.66,.23]]) {
  const band=mesh(new THREE.TorusGeometry(r,.014,5,24),'bellDark',0,bellY+y,bellZ,bellGroup);
  band.rotation.x=Math.PI/2;
}
box(.82,.10,.10,0,1.58,bellZ,'wood');
bar([0,bellY+.82,bellZ],[0,1.58,bellZ],.06,'bellDark',bellGroup);
bar([-.16,1.58,bellZ],[-.16,bellY+.72,bellZ],.018,'bellDark',bellGroup);
bar([.16,1.58,bellZ],[.16,bellY+.72,bellZ],.018,'bellDark',bellGroup);
mesh(new THREE.SphereGeometry(.042,8,6),'bellDark',0,bellY+.05,bellZ,bellGroup);
// Visible clapper: the short drop below the bell mouth makes the suspension read at map scale.
bar([0,bellY+.02,bellZ],[0,bellY-.24,bellZ],.022,'bellDark',bellGroup);
const clapper = mesh(new THREE.SphereGeometry(.052,8,6),'bellDark',0,bellY-.27,bellZ,bellGroup);
clapper.name = 'bell-clapper';
// Horizontal wooden striker beside the bell, outside the main front silhouette.
bar([.57,.82,-.23],[.57,.82,.54],.047);
for(const z of [-.17,.47]) bar([.57,.84,z],[.57,1.50,z],.009,'bellDark');

// Merge architectural pieces by material, retaining the bell assembly and adaptive foundation.
const batches=new Map();
for(const object of [...part.children]) {
  if(!(object instanceof THREE.Mesh)) continue;
  object.updateMatrix();
  const geometry=object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
  geometry.applyMatrix4(object.matrix);
  geometry.deleteAttribute('uv');
  if(!batches.has(object.material)) batches.set(object.material,[]);
  batches.get(object.material).push(geometry);
  part.remove(object);
  object.geometry.dispose();
}
for(const [material,geometries] of batches) {
  part.add(new THREE.Mesh(mergeGeometries(geometries,false),material));
  geometries.forEach(g=>g.dispose());
}
const foundation=mesh(new THREE.BoxGeometry(2.24,.08,1.86,8,1,6),'stone',0,-.04,0);
foundation.name='terrain-foundation';
foundation.userData.terrainFoundation=true;
// Serialize local transforms for the retained bell group as well as merged meshes.
root.updateMatrixWorld(true);
const out=fileURLToPath(new URL('../public/poetry/landmarks/hanshan-v1.json',import.meta.url));
fs.writeFileSync(out,JSON.stringify(root.toJSON()));
console.log(`Saved Hanshan bell pavilion (${fs.statSync(out).size} bytes)`);
