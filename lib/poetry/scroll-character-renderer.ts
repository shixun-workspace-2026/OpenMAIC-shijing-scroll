import type { ScrollBone, ScrollCharacterRig } from './scroll-character-rigs';

// Draw only the isolated character texture. The scenery and anything in front
// of the character (such as a desk) stay in the regular scroll layers.
const maxBones = 4;
const identity = [1, 0, 0, 0] as const;
type Transform = readonly [cos: number, sin: number, x: number, y: number];

function smoothstep(t: number) {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function boneWeight(bone: ScrollBone, x: number, y: number) {
  const [l, t, r, b] = bone.core;
  const [left, top, right, bottom] = bone.feather;
  const dx = Math.max((l - x) / left, (x - r) / right, 0);
  const dy = Math.max((t - y) / top, (y - b) / bottom, 0);
  return 1 - smoothstep(Math.hypot(dx, dy));
}

export function createScrollCharacterMesh(width: number, height: number, rig: ScrollCharacterRig) {
  const cols = Math.ceil(width / 3);
  const rows = Math.ceil(height / 3);
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 6);
  const indices = new Uint16Array(cols * rows * 6);
  let triangle = 0;

  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++) {
      const point = row * (cols + 1) + col;
      const offset = point * 6;
      const x = (col * width) / cols;
      const y = (row * height) / rows;
      vertices[offset] = x;
      vertices[offset + 1] = y;

      // Child bones take priority. In a rigid core the remaining weight is zero;
      // the weight left outside the joints belongs to the anchored painting.
      let remaining = 1;
      for (let index = rig.bones.length - 1; index >= 0; index--) {
        const weight = remaining * boneWeight(rig.bones[index], x, y);
        vertices[offset + 2 + index] = weight;
        remaining -= weight;
      }

      if (row < rows && col < cols) {
        const down = point + cols + 1;
        indices.set([point, point + 1, down, point + 1, down + 1, down], triangle);
        triangle += 6;
      }
    }
  }
  return { vertices, indices };
}

function mapPoint([c, s, x, y]: Transform, point: readonly [number, number]) {
  return [c * point[0] - s * point[1] + x, s * point[0] + c * point[1] + y] as const;
}

function compose(parent: Transform, local: Transform): Transform {
  const [c, s] = parent;
  const [lc, ls, lx, ly] = local;
  const [x, y] = mapPoint(parent, [lx, ly]);
  return [c * lc - s * ls, s * lc + c * ls, x, y];
}

export function sampleScrollCharacterRig(rig: ScrollCharacterRig, time: number) {
  const transforms: Transform[] = [];
  for (const bone of rig.bones) {
    const end = Math.max(
      1,
      bone.keys.findIndex(([at]) => at >= time),
    );
    const [from, x = 0, y = 0, angle = 0, contact = 0] = bone.keys[end - 1];
    const [to, nextX = 0, nextY = 0, nextAngle = 0, nextContact = 0] = bone.keys[end];
    const fraction = smoothstep((time - from) / (to - from));
    const theta = ((angle + (nextAngle - angle) * fraction) * Math.PI) / 180;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const [px, py] = bone.pivot;
    const local: Transform = [
      c,
      s,
      px - c * px + s * py + x + (nextX - x) * fraction,
      py - s * px - c * py + y + (nextY - y) * fraction,
    ];
    let pose = bone.parent === undefined ? local : compose(transforms[bone.parent], local);
    const strength = contact + (nextContact - contact) * fraction;
    if (bone.contact && strength > 0) {
      const [sx, sy] = mapPoint(pose, bone.contact.from);
      const [tx, ty] = mapPoint(transforms[bone.contact.bone], bone.contact.to);
      pose = [pose[0], pose[1], pose[2] + (tx - sx) * strength, pose[3] + (ty - sy) * strength];
    }
    transforms.push(pose);
  }

  return transforms;
}

const vertexSource = `
  attribute vec2 rest;
  attribute vec4 weights;
  uniform vec2 size;
  uniform vec4 bones[4];
  varying vec2 uv;
  vec2 moveBy(vec4 bone) {
    return vec2(bone.x * rest.x - bone.y * rest.y, bone.y * rest.x + bone.x * rest.y) + bone.zw;
  }
  void main() {
    vec2 p = rest * (1.0 - dot(weights, vec4(1.0)));
    p += moveBy(bones[0]) * weights.x + moveBy(bones[1]) * weights.y;
    p += moveBy(bones[2]) * weights.z + moveBy(bones[3]) * weights.w;
    uv = rest / size;
    gl_Position = vec4(2.0 * p.x / size.x - 1.0, 1.0 - 2.0 * p.y / size.y, 0.0, 1.0);
  }
`;

const fragmentSource = `
  precision mediump float;
  uniform sampler2D image;
  varying vec2 uv;
  void main() {
    gl_FragColor = texture2D(image, uv);
  }
`;

function compile(gl: WebGLRenderingContext, kind: number, source: string) {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

interface ResidentMesh {
  vertices: WebGLBuffer;
  indices: WebGLBuffer;
  texture: WebGLTexture;
  count: number;
}

function createRenderer() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl', { antialias: false, depth: false });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  const restLocation = gl.getAttribLocation(program, 'rest');
  const weightLocation = gl.getAttribLocation(program, 'weights');
  const sizeLocation = gl.getUniformLocation(program, 'size');
  const boneLocation = gl.getUniformLocation(program, 'bones[0]');
  const meshes = new WeakMap<HTMLImageElement, ResidentMesh>();
  const transforms = new Float32Array(maxBones * 4);

  return function draw(
    target: CanvasRenderingContext2D,
    bitmap: HTMLImageElement,
    rig: ScrollCharacterRig,
    time: number,
  ) {
    if (gl.isContextLost()) return false;
    const { naturalWidth: width, naturalHeight: height } = bitmap;
    let mesh = meshes.get(bitmap);
    if (!mesh) {
      const texture = gl.createTexture();
      const vertices = gl.createBuffer();
      const indices = gl.createBuffer();
      if (!texture || !vertices || !indices) return false;
      const geometry = createScrollCharacterMesh(width, height, rig);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      mesh = { vertices, indices, texture, count: geometry.indices.length };
      meshes.set(bitmap, mesh);
    }

    // Grow only when necessary. The visible poets share this scratch surface
    // rather than competing for a WebGL context per poet.
    if (surface.width < width) surface.width = width;
    if (surface.height < height) surface.height = height;
    gl.viewport(0, surface.height - height, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
    gl.vertexAttribPointer(restLocation, 2, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(weightLocation, 4, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(restLocation);
    gl.enableVertexAttribArray(weightLocation);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    gl.bindTexture(gl.TEXTURE_2D, mesh.texture);
    gl.uniform2f(sizeLocation, width, height);

    const pose = sampleScrollCharacterRig(rig, time);
    for (let index = 0; index < maxBones; index++) {
      transforms.set(pose[index] ?? identity, index * 4);
    }
    gl.uniform4fv(boneLocation, transforms);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    target.clearRect(0, 0, width, height);
    target.drawImage(surface, 0, 0, width, height, 0, 0, width, height);
    return true;
  };
}

let renderer: ReturnType<typeof createRenderer> | undefined;

export function drawScrollCharacter(
  target: CanvasRenderingContext2D,
  bitmap: HTMLImageElement,
  rig: ScrollCharacterRig,
  time: number,
) {
  if (renderer === undefined) renderer = createRenderer();
  return renderer?.(target, bitmap, rig, time) ?? false;
}
