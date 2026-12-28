import * as THREE from 'three';

const modelData = new Map<string, Promise<ReturnType<THREE.Group['toJSON']>>>();

/** Cache serialized data, while giving each mount its own disposable GPU resources. */
export async function loadTerrainLandmark(url: string, name: string): Promise<THREE.Group> {
  let pending = modelData.get(url);
  if (!pending) {
    pending = fetch(url)
      .then(async response => {
        if (!response.ok) throw new Error('Landmark unavailable');
        const data = await response.json();
        if (data?.object?.type !== 'Group' || !Array.isArray(data.geometries))
          throw new Error('Invalid landmark model');
        return data;
      })
      .catch(error => {
        modelData.delete(url);
        throw error;
      });
    modelData.set(url, pending);
  }
  const model = new THREE.ObjectLoader().parse(await pending) as THREE.Group;
  model.name = name;
  for (const part of model.children) {
    const footprint = part.userData.terrainPart;
    if (!footprint) continue;
    const geometry = new THREE.PlaneGeometry(footprint.width * 1.28, footprint.depth * 1.28, 8, 8);
    geometry.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      vertexShader: 'varying vec2 localUV; void main(){ localUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 localUV; void main(){ vec2 edge=min(localUV,1.-localUV); float a=smoothstep(0.,.24,min(edge.x,edge.y)); gl_FragColor=vec4(.25,.23,.17,a*.19); }',
    }));
    shadow.name = 'terrain-contact-shadow';
    shadow.userData.terrainShadow = true;
    part.add(shadow);
  }
  return model;
}

export function seatLandmarkOnTerrain(
  model: THREE.Group,
  x: number,
  z: number,
  heightAt: (x: number, z: number) => number,
  scale: number,
) {
  const anchorY = heightAt(x, z);
  model.position.set(x, anchorY, z);
  model.scale.setScalar(scale);
  for (const part of model.children) {
    const footprint = part.userData.terrainPart;
    if (!footprint) continue;
    let support = -Infinity;
    for (let ix = -6; ix <= 6; ix++)
      for (let iz = -6; iz <= 6; iz++)
        support = Math.max(support, heightAt(
          x + (footprint.x + (ix / 12) * footprint.width) * scale,
          z + (footprint.z + (iz / 12) * footprint.depth) * scale,
        ));
    const floor = support + 0.006;
    part.position.y = (floor - anchorY) / scale;
    part.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!child.userData.terrainFoundation && !child.userData.terrainShadow) return;
      const positions = child.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i), pz = positions.getZ(i);
        const terrain = heightAt(x + (footprint.x + px) * scale, z + (footprint.z + pz) * scale);
        if (child.userData.terrainShadow)
          positions.setY(i, (terrain + 0.004 - floor) / scale - child.position.y);
        else if (positions.getY(i) < 0)
          positions.setY(i, (terrain - 0.025 - floor) / scale - child.position.y);
      }
      positions.needsUpdate = true;
      child.geometry.computeVertexNormals();
      child.geometry.computeBoundingSphere();
    });
  }
  model.updateMatrixWorld(true);
  model.userData.labelHeight = new THREE.Box3().setFromObject(model).max.y + 0.12;
}

export interface LandmarkFraming {
  readonly bounds?: THREE.Box3;
  readonly points?: readonly THREE.Vector3[];
  readonly aspect?: number;
  readonly fovDeg?: number;
  readonly rightOccludedRatio?: number;
}

/** Frame the seated building, with room for its setting and the right-hand inspector. */
function framedLandmarkView(
  bounds: THREE.Box3, anchor: THREE.Vector3, shiftedTarget: THREE.Vector3,
  heightAt: (x: number, z: number) => number, bearing: number, elevationDeg: number,
  framing: LandmarkFraming,
) {
  const target = bounds.getCenter(new THREE.Vector3());
  target.x += shiftedTarget.x - anchor.x;
  target.z += shiftedTarget.z - anchor.z;
  const corners: THREE.Vector3[] = framing.points?.map(p => p.clone().sub(target)) ?? [];
  if (!corners.length) for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y])
    for (const z of [bounds.min.z, bounds.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(target));
  const tanY = Math.tan(THREE.MathUtils.degToRad(framing.fovDeg ?? 40) / 2);
  const tanX = tanY * Math.max(.2, framing.aspect ?? 1.5);
  const availableWidth = 1 - THREE.MathUtils.clamp(framing.rightOccludedRatio ?? 0, 0, .45);
  const preferred = THREE.MathUtils.clamp(elevationDeg, 20, 78);
  const subject = bounds.getCenter(new THREE.Vector3());
  subject.y = bounds.min.y + (bounds.max.y - bounds.min.y) * .3;
  let camPos = target.clone();
  for (const angle of [preferred, ...[38, 48, 60, 70, 78].filter(a => a > preferred)]) {
    const pitch = THREE.MathUtils.degToRad(angle);
    const direction = new THREE.Vector3(Math.sin(bearing) * Math.cos(pitch), Math.sin(pitch), Math.cos(bearing) * Math.cos(pitch));
    const right = new THREE.Vector3(Math.cos(bearing), 0, -Math.sin(bearing));
    const up = new THREE.Vector3().crossVectors(direction, right);
    // Fit projected corners rather than the world-axis height: roofs and bridge decks have depth.
    let distance = 1.6;
    for (const p of corners) distance = Math.max(distance,
      p.dot(direction) + Math.abs(p.dot(up)) / (tanY * .3),
      p.dot(direction) + Math.abs(p.dot(right)) / (tanX * availableWidth * .6),
    );
    camPos = target.clone().addScaledVector(direction, distance);
    let blocked = false;
    for (let i = 0; i < 80; i++) {
      const p = camPos.clone().lerp(subject, i / 80);
      if (heightAt(p.x, p.z) > p.y - .025) { blocked = true; break; }
    }
    if (!blocked) break;
  }
  return { target, camPos };
}

/** Raise the camera only when foreground terrain would hide the architecture. */
export function landmarkFocusView(
  anchor: THREE.Vector3,
  shiftedTarget: THREE.Vector3,
  heightAt: (x: number, z: number) => number,
  distance = 10.5,
  bearing?: number,
  elevationDeg = 38,
  framing?: LandmarkFraming,
) {
  if (framing?.bounds && !framing.bounds.isEmpty()) {
    return framedLandmarkView(framing.bounds, anchor, shiftedTarget, heightAt, bearing ?? -.11, elevationDeg, framing);
  }
  const target = shiftedTarget.clone();
  target.y = anchor.y + 0.27;
  let camPos = target.clone();
  const preferredElevation = THREE.MathUtils.clamp(elevationDeg, 10, 78);
  for (const angle of [preferredElevation, ...[38, 48, 60, 70, 78].filter(value => value > preferredElevation)]) {
    const pitch = THREE.MathUtils.degToRad(angle);
    const horizontal = Math.cos(pitch) * distance;
    camPos = target.clone().add(new THREE.Vector3(
      bearing == null ? -0.09 * distance : Math.sin(bearing) * horizontal,
      Math.sin(pitch) * distance,
      bearing == null ? horizontal : Math.cos(bearing) * horizontal,
    ));
    const subject = anchor.clone().add(new THREE.Vector3(0, 0.18, 0));
    let blocked = false;
    for (let i = 1; i < 80; i++) {
      const point = camPos.clone().lerp(subject, i / 80);
      if (heightAt(point.x, point.z) > point.y - 0.025) { blocked = true; break; }
    }
    if (!blocked) break;
  }
  return { target, camPos };
}
