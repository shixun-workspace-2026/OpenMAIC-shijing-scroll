import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// The paintings fix identity, hull and perspective. Articulated sleeves, hands
// and one rigid paddle are rendered together, so the grip cannot drift frames.
const dest = path.resolve('public/poetry/characters/traveler');
const review = path.resolve(process.argv[2] ?? 'design/traveler-boat-25d');
const requested = process.argv.slice(3);
const sourceAtlas = path.resolve('public/poetry/characters/traveler/scholar-boat-25d-v4.webp');
const version = 6;
const W = 512,
  H = 384,
  frames = 24,
  cellW = 256,
  cellH = 192;
const specs = [
  {
    id: 's',
    f: [0, 0.75],
    side: [-1, 0],
    near: [230, 141],
    far: [278, 141],
    pivot: [215, 181],
    scale: 0.78,
    erase: [
      [224, 162],
      [281, 162],
      [284, 188],
      [229, 190],
    ],
  },
  {
    id: 'se',
    f: [0.85, 0.45],
    side: [-0.65, 0.65],
    near: [182, 119],
    far: [224, 118],
    pivot: [213, 185],
    scale: 0.9,
    erase: [
      [180, 144],
      [228, 144],
      [237, 177],
      [177, 183],
    ],
  },
  {
    id: 'e',
    f: [1, 0],
    side: [0, 1],
    near: [236, 160],
    far: [257, 160],
    pivot: [280, 218],
    scale: 1,
    erase: [
      [235, 195],
      [268, 191],
      [280, 214],
      [238, 225],
    ],
  },
  {
    id: 'ne',
    f: [0.85, -0.5],
    side: [0.6, 0.7],
    near: [270, 113],
    far: [243, 110],
    pivot: [299, 172],
    scale: 0.9,
    erase: [
      [276, 143],
      [301, 142],
      [311, 169],
      [281, 181],
    ],
  },
  {
    id: 'n',
    f: [0, -0.8],
    side: [1, 0],
    near: [269, 132],
    far: [244, 132],
    pivot: [279, 150],
    scale: 0.55,
    erase: null,
  },
  {
    id: 'nw',
    f: [-0.75, -0.5],
    side: [-0.65, 0.65],
    near: [261, 117],
    far: [226, 115],
    pivot: [235, 172],
    scale: 0.85,
    erase: [
      [239, 157],
      [266, 153],
      [271, 178],
      [243, 181],
    ],
  },
  {
    id: 'w',
    f: [-1, 0],
    side: [0, 1],
    near: [271, 148],
    far: [232, 150],
    pivot: [220, 203],
    scale: 1,
    erase: [
      [215, 177],
      [250, 178],
      [262, 204],
      [220, 211],
    ],
  },
  {
    id: 'sw',
    f: [-0.8, 0.5],
    side: [0.65, 0.65],
    near: [250, 116],
    far: [278, 118],
    pivot: [265, 176],
    scale: 0.9,
    erase: [
      [229, 143],
      [265, 147],
      [266, 168],
      [227, 170],
    ],
  },
];
await mkdir(dest, { recursive: true });
await mkdir(review, { recursive: true });

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
function segment(ctx, from, to, width, fill) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#50584a';
  ctx.lineWidth = width + 2.2;
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();
}
function sleeve(ctx, shoulder, hand, near, scale = 1) {
  ctx.save();
  ctx.translate(...shoulder);
  ctx.scale(scale, scale);
  hand = [(hand[0] - shoulder[0]) / scale, (hand[1] - shoulder[1]) / scale];
  shoulder = [0, 0];
  const elbow = [
    shoulder[0] + (hand[0] - shoulder[0]) * 0.36 - (near ? 8 : 0),
    Math.max(shoulder[1] + 27, hand[1] - 8),
  ];
  ctx.fillStyle = near ? '#a4ad98' : '#849681';
  polygon(ctx, [
    [shoulder[0] - 8, shoulder[1] - 2],
    [shoulder[0] + 9, shoulder[1] + 2],
    [elbow[0] + 10, elbow[1] - 9],
    [hand[0] + 2, hand[1] - 8],
    [hand[0] + 1, hand[1] + 9],
    [elbow[0] - 9, elbow[1] + 14],
    [shoulder[0] - 13, shoulder[1] + 27],
  ]);
  ctx.fill();
  ctx.strokeStyle = '#5e6a58';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = near ? '#c6caba' : '#a8b7a1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(shoulder[0] - 4, shoulder[1] + 12);
  ctx.lineTo(elbow[0] - 5, elbow[1] + 5);
  ctx.lineTo(hand[0] - 7, hand[1] + 4);
  ctx.stroke();
  const direction = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
  ctx.save();
  ctx.translate(...hand);
  ctx.rotate(direction);
  ctx.fillStyle = '#e6ddc6';
  ctx.strokeStyle = '#68705d';
  ctx.lineWidth = 1;
  ctx.fillRect(-10, -8, 7, 16);
  ctx.strokeRect(-10, -8, 7, 16);
  ctx.restore();
  ctx.restore();
}
function hand(ctx, p, angle) {
  ctx.save();
  ctx.translate(...p);
  ctx.rotate(angle);
  ctx.fillStyle = '#e8d1a4';
  ctx.strokeStyle = '#766d54';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.5, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1, -2);
  ctx.lineTo(0, 1.5);
  ctx.moveTo(1, -2);
  ctx.lineTo(2, 1);
  ctx.stroke();
  ctx.restore();
}
function oar(ctx, top, blade) {
  const dx = blade[0] - top[0],
    dy = blade[1] - top[1],
    length = Math.hypot(dx, dy),
    a = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(...top);
  ctx.rotate(a);
  segment(ctx, [0, 0], [length - 31, 0], 5.5, '#b79a65');
  const gradient = ctx.createLinearGradient(0, -9, 0, 9);
  gradient.addColorStop(0, '#d5ba7d');
  gradient.addColorStop(0.55, '#bb985e');
  gradient.addColorStop(1, '#9c7b4f');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(length - 42, -3);
  ctx.bezierCurveTo(length - 27, -10, length - 12, -12, length + 1, -6);
  ctx.lineTo(length + 4, 0);
  ctx.lineTo(length + 1, 6);
  ctx.bezierCurveTo(length - 12, 12, length - 27, 10, length - 42, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#705b3e';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = '#ead49d';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(length - 34, -2);
  ctx.lineTo(length - 4, -3);
  ctx.stroke();
  ctx.restore();
}
function poseAt(phase) {
  const p = ((phase % 1) + 1) % 1;
  // Entry 0-.12, long immersed pull .12-.64, exit .64-.74,
  // fast aerial recovery .74-1. Unequal timing reads as a stroke, not a pendulum.
  if (p < 0.12) return { sweep: 1, lift: 1 - p / 0.12, wet: p > 0.05 };
  if (p < 0.64) return { sweep: Math.cos(((p - 0.12) / 0.52) * Math.PI), lift: 0, wet: true };
  if (p < 0.74) return { sweep: -1, lift: (p - 0.64) / 0.1, wet: false };
  return { sweep: -Math.cos(((p - 0.74) / 0.26) * Math.PI), lift: 1, wet: false };
}
const paintedAtlas = await loadImage(await readFile(sourceAtlas));
const atlas = [],
  contacts = [];
for (const [row, spec] of specs.entries()) {
  if (requested.length && !requested.includes(spec.id)) continue;
  const image = await loadImage(
    path.resolve('design/traveler-boat-25d/assets/base-' + spec.id + '.webp'),
  );
  const clean = createCanvas(W, H),
    bc = clean.getContext('2d');
  bc.drawImage(image, 0, 0);
  if (spec.erase) {
    const g = bc.createLinearGradient(spec.near[0], spec.near[1], spec.pivot[0], spec.pivot[1]);
    g.addColorStop(0, '#a3ae99');
    g.addColorStop(1, '#8f9e88');
    bc.fillStyle = g;
    polygon(bc, spec.erase);
    bc.fill();
  }
  const paintings = [];
  for (let col = 0; col <= frames; col++) {
    const idle = col === 0,
      phase = (col - 1) / frames;
    const c = createCanvas(W, H),
      ctx = c.getContext('2d');
    const pose = idle ? { sweep: 0, lift: 1, wet: false } : poseAt(phase);
    const pivot = [spec.pivot[0], spec.pivot[1] - pose.lift * 9 * spec.scale];
    const offset = [
      (spec.f[0] * pose.sweep * 105 + spec.side[0] * 95) * spec.scale,
      (spec.f[1] * pose.sweep * 105 + spec.side[1] * 95 + 23 - pose.lift * 34) * spec.scale,
    ];
    const len = Math.hypot(...offset),
      axis = [offset[0] / len, offset[1] / len];
    // All artwork is seen from outside the hull. In every view the stroke
    // belongs on the camera-facing gunwale; do not drop the blade on left views.
    const top = [pivot[0] - offset[0] * 0.44, pivot[1] - offset[1] * 0.44];
    const low = [pivot[0] - offset[0] * 0.1, pivot[1] - offset[1] * 0.1];
    const blade = [pivot[0] + offset[0], pivot[1] + offset[1]];
    ctx.drawImage(idle ? image : clean, 0, 0);
    // Idle keeps the same complete grip, with the blade lifted clear of water.
    if (idle) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(clean, 0, 0);
      oar(ctx, top, blade);
      sleeve(ctx, spec.far, top, false, spec.scale);
      sleeve(ctx, spec.near, low, true, spec.scale);
      hand(ctx, top, Math.atan2(axis[1], axis[0]));
      hand(ctx, low, Math.atan2(axis[1], axis[0]));
    } else {
      // Whole paddle above the hull, sleeves and fingers above the shaft.
      oar(ctx, top, blade);
      sleeve(ctx, spec.far, top, false, spec.scale);
      sleeve(ctx, spec.near, low, true, spec.scale);
      hand(ctx, top, Math.atan2(axis[1], axis[0]));
      hand(ctx, low, Math.atan2(axis[1], axis[0]));
      if (pose.wet) {
        ctx.strokeStyle = 'rgba(111,163,162,.7)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.ellipse(
          blade[0],
          blade[1] + 1,
          14 + Math.sin(phase * 6) * 3,
          3.5,
          0,
          0.08,
          Math.PI * 1.8,
        );
        ctx.stroke();
        ctx.strokeStyle = 'rgba(228,244,230,.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(blade[0] + 2, blade[1] + 2, 20, 5, 0, 0.1, Math.PI * 0.86);
        ctx.stroke();
      }
      // A short fading wake stays under the stern and is absent when moored.
      ctx.strokeStyle = 'rgba(128,170,164,.38)';
      ctx.lineWidth = 1.2;
      const stern = {
        s: [256, 48],
        se: [93, 132],
        e: [64, 244],
        ne: [70, 249],
        n: [256, 265],
        nw: [383, 255],
        w: [441, 222],
        sw: [402, 65],
      }[spec.id];
      for (let k = 0; k < 3; k++) {
        const wake = 4 + k * 5 + ((phase * 6) % 6);
        const x = stern[0] - spec.f[0] * wake,
          y = stern[1] - spec.f[1] * wake;
        ctx.beginPath();
        ctx.ellipse(x, y, 13 + k * 3, 2.5, 0, 0.15, Math.PI * 0.9);
        ctx.stroke();
      }
    }
    // Retain the painted near-side right views. Left views use their matched
    // side counterpart (not a fore/aft substitution), keeping the blade outside
    // the near gunwale. Front and back remain independent paintings.
    const paintedRow = { se: 1, e: 2, w: 2, sw: 1 }[spec.id];
    if (paintedRow !== undefined) {
      const sourceColumn = col === 0 ? 1 : col;
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      if (spec.id === 'w' || spec.id === 'sw') {
        ctx.translate(W, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(
        paintedAtlas,
        sourceColumn * cellW,
        paintedRow * cellH,
        cellW,
        cellH,
        0,
        0,
        W,
        H,
      );
      ctx.restore();
    }
    const png = c.toBuffer('image/png');
    paintings.push(png);
    const frame = await sharp(png).resize(cellW, cellH).png().toBuffer();
    atlas.push({ input: frame, left: col * cellW, top: row * cellH });
    if ([0, 1, 7, 13, 19].includes(col))
      contacts.push({
        input: frame,
        left: [0, 1, 7, 13, 19].indexOf(col) * cellW,
        top: row * cellH,
      });
  }
  await mkdir(path.join(review, 'frames-' + spec.id), { recursive: true });
  for (let i = 0; i < paintings.length; i++)
    await writeFile(
      path.join(review, 'frames-' + spec.id, String(i).padStart(2, '0') + '.png'),
      paintings[i],
    );
}
await sharp({
  create: { width: 1280, height: specs.length * cellH, channels: 3, background: '#f5efe2' },
})
  .composite(contacts)
  .png()
  .toFile(path.join(review, 'motion-contact.png'));
await sharp({
  create: {
    width: (frames + 1) * cellW,
    height: specs.length * cellH,
    channels: 4,
    background: '#00000000',
  },
})
  .composite(atlas)
  .webp({ quality: 92, alphaQuality: 100 })
  .toFile(path.join(review, 'boat-atlas-candidate.webp'));
await writeFile(
  path.join(review, 'manifest-candidate.json'),
  JSON.stringify(
    {
      directions: specs.map((s) => s.id),
      columns: frames + 1,
      rows: specs.length,
      frameWidth: cellW,
      frameHeight: cellH,
      waterline: 140,
    },
    null,
    2,
  ),
);
if (!requested.length) {
  await sharp(path.join(review, 'boat-atlas-candidate.webp')).toFile(
    path.join(dest, `scholar-boat-25d-v${version}.webp`),
  );
  await writeFile(
    path.join(dest, `scholar-boat-25d-v${version}.json`),
    JSON.stringify(
      {
        version,
        url: `/poetry/characters/traveler/scholar-boat-25d-v${version}.webp`,
        paddlePlacement: 'camera-facing outside gunwale',
        mirroredSidePairs: [
          ['e', 'w'],
          ['se', 'sw'],
        ],
        directions: specs.map((s) => s.id),
        columns: frames + 1,
        rows: specs.length,
        frameWidth: cellW,
        frameHeight: cellH,
        rowFrames: frames,
        waterline: 140,
      },
      null,
      2,
    ),
  );
}
console.log('Built rowing candidate: ' + specs.map((s) => s.id).join(', '));
