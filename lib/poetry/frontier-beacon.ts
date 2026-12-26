import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Measured in the existing frontier-pass GLB's normalized local coordinates.
export const FRONTIER_HEARTH = { x: 0.598, y: 0.938, z: 0.106 } as const;

const vertexShader = /* glsl */ `
  uniform float time;
  varying vec3 flameNormal;
  varying vec3 viewPosition;
  varying float height;
  varying vec2 flowUV;
  void main() {
    vec3 p = position;
    height = p.y;
    flowUV = uv;
    float angle = atan(p.z, p.x);
    // The root stays still; ripples and bending grow toward the tip.
    float ripple = sin(p.y * 15.0 - time * 8.0 + angle * 3.0)
      * 0.13 * p.y + sin(p.y * 24.0 - time * 12.0 + angle) * 0.06 * p.y;
    p.xz *= 1.0 + ripple;
    p.x += (sin(time * 4.1 + p.y * 7.0) * 0.10
      + sin(time * 6.7 + p.y * 11.0) * 0.035) * p.y * p.y;
    p.z += cos(time * 3.2 + p.y * 6.0) * 0.065 * p.y * p.y;
    p.y *= 1.0 + sin(time * 5.2) * 0.045 * p.y;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    viewPosition = mvPosition.xyz;
    flameNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float time;
  varying vec3 flameNormal;
  varying vec3 viewPosition;
  varying float height;
  varying vec2 flowUV;
  void main() {
    float facing = abs(dot(normalize(flameNormal), normalize(-viewPosition)));
    float streams = sin(flowUV.x * 31.4 + height * 16.0 - time * 7.0) * 0.5 + 0.5;
    float warmth = clamp((1.0-height) * 0.78 + facing * 0.38 + streams * 0.10, 0.0, 1.0);
    vec3 color = mix(vec3(0.68,0.045,0.006), vec3(1.0,0.27,0.015), smoothstep(0.1,0.7,warmth));
    color = mix(color, vec3(1.0,0.72,0.17), smoothstep(0.72,1.0,warmth));
    float alpha = (0.70 + facing * 0.25) * (1.0-smoothstep(0.87,1.0,height));
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function smokeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(100,91,78,0.5)');
  gradient.addColorStop(0.45, 'rgba(110,102,90,0.25)');
  gradient.addColorStop(1, 'rgba(120,112,100,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One grounded beacon fire shared by every frontier-pass instance. */
export function attachFrontierBeaconFire(root: THREE.Group): THREE.Group {
  const existing = root.getObjectByName('frontier-beacon-fire');
  if (existing instanceof THREE.Group) return existing;
  const fire = new THREE.Group();
  fire.name = 'frontier-beacon-fire';
  fire.position.set(FRONTIER_HEARTH.x, FRONTIER_HEARTH.y, FRONTIER_HEARTH.z);
  fire.userData.ignoreLabelBounds = true;

  const coalMaterial = new THREE.MeshStandardMaterial({
    color: 0x482315,
    emissive: 0xb8400c,
    emissiveIntensity: 0.65,
    roughness: 1,
  });
  const coals = new THREE.Mesh(new THREE.SphereGeometry(0.063, 12, 6), coalMaterial);
  coals.name = 'beacon-embers';
  coals.scale.set(1, 0.18, 1);
  coals.position.y = -0.004;
  fire.add(coals);

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });
  const profile = [
    [0, 0],
    [0.18, 0.025],
    [0.29, 0.12],
    [0.33, 0.25],
    [0.27, 0.43],
    [0.2, 0.59],
    [0.13, 0.74],
    [0.075, 0.87],
    [0.025, 0.96],
    [0, 1],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  // Three connected-looking licks share the same hearth/root and one mesh.
  // The short shoulders break up a candle-like silhouette without creating
  // independent, displaced torch emitters.
  const tongues = [
    { height: 1, width: 1, x: 0, z: 0 },
    { height: 0.73, width: 0.64, x: 0.25, z: 0.05 },
    { height: 0.61, width: 0.6, x: -0.23, z: 0.1 },
  ].map((spec) => {
    const geometry = new THREE.LatheGeometry(
      profile.map((point) => new THREE.Vector2(point.x * spec.width, point.y * spec.height)),
      24,
    );
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const progress = position.getY(i) / spec.height;
      position.setX(i, position.getX(i) + spec.x * progress * progress);
      position.setZ(i, position.getZ(i) + spec.z * progress * progress);
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  const geometry = mergeGeometries(tongues);
  tongues.forEach((tongue) => tongue.dispose());
  const flame = new THREE.Mesh(geometry, material);
  flame.name = 'beacon-flame-volume';
  flame.scale.set(0.225, 0.325, 0.225);
  flame.position.y = 0;
  fire.add(flame);

  const texture = smokeTexture();
  const smoke: THREE.Sprite[] = [];
  if (texture)
    for (let i = 0; i < 7; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: true,
          toneMapped: false,
          color: 0xb4aa99,
        }),
      );
      sprite.name = `beacon-smoke-${i}`;
      fire.add(sprite);
      smoke.push(sprite);
    }
  const priorUpdate = root.userData.update as
    | ((elapsed: number, reducedMotion: boolean) => void)
    | undefined;
  const update = (elapsed: number, reducedMotion = false) => {
    priorUpdate?.(elapsed, reducedMotion);
    const t = reducedMotion ? 0 : elapsed;
    material.uniforms.time.value = t;
    material.uniformsNeedUpdate = true;
    coalMaterial.emissiveIntensity = 0.6 + Math.sin(t * 3.1) * 0.07;
    smoke.forEach((sprite, i) => {
      const p = (t * 0.19 + i / smoke.length) % 1;
      sprite.position.set(
        0.018 * p + Math.sin(t * 0.8 + i) * 0.026 * p,
        0.29 + p * 0.65,
        Math.cos(t * 0.65 + i) * 0.02 * p,
      );
      sprite.scale.set(0.075 + p * 0.12, 0.13 + p * 0.17, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.14;
    });
  };
  root.add(fire);
  root.userData.update = update;
  update(0);
  return fire;
}
