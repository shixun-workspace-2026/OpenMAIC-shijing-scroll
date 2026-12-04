import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const sharp = require('sharp');

const CELL_W = 192;
const CELL_H = 208;
const COLS = 8;
const ROWS = 8;
const TARGET_BODY_HEIGHT = 166;
const FOOT_BASELINE_Y = 196;

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/**
 * Flood-fill transparent background strictly from outer edges so enclosed
 * warm-cream fur, scrolls, and paper cranes remain 100% opaque.
 */
function floodFillOuterBg(data, width, height, threshold = 24) {
  const samples = [];
  for (const [cx, cy] of [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
  ]) {
    const idx = (cy * width + cx) * 4;
    if (data[idx + 3] > 200) {
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }
  if (!samples.length) return;
  const bgR = samples.reduce((s, p) => s + p[0], 0) / samples.length;
  const bgG = samples.reduce((s, p) => s + p[1], 0) / samples.length;
  const bgB = samples.reduce((s, p) => s + p[2], 0) / samples.length;

  const visited = new Uint8Array(width * height);
  const bgMask = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const tryPush = (x, y) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    if (data[idx + 3] === 0) {
      visited[pos] = 1;
      bgMask[pos] = 1;
      queue[tail++] = pos;
      return;
    }
    if (colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB) <= threshold) {
      visited[pos] = 1;
      bgMask[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < width; x++) {
    tryPush(x, 0);
    tryPush(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    tryPush(0, y);
    tryPush(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    if (x > 0) tryPush(x - 1, y);
    if (x < width - 1) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y < height - 1) tryPush(x, y + 1);
  }

  for (let i = 0; i < width * height; i++) {
    if (bgMask[i]) data[i * 4 + 3] = 0;
  }

  // Soft 1px anti-alias feathering along outer contour
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pos = y * width + x;
      if (bgMask[pos]) continue;
      if (bgMask[pos - 1] || bgMask[pos + 1] || bgMask[pos - width] || bgMask[pos + width]) {
        const idx = pos * 4;
        const d = colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
        if (d < threshold * 1.9) {
          const alpha = Math.max(
            0,
            Math.min(255, Math.round(((d - threshold * 0.7) / (threshold * 1.2)) * 255)),
          );
          data[idx + 3] = Math.min(data[idx + 3], alpha);
        }
      }
    }
  }
}

/** Find lowest-ink split coordinates near nominal uniform grid lines. */
function findGridCuts(data, width, height, count, axis) {
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];
  const length = axis === 'x' ? width : height;
  const cuts = [0];
  for (let i = 1; i < count; i++) {
    const nominal = Math.floor((length * i) / count);
    const window = Math.floor(length * 0.06);
    let best = nominal;
    let bestInk = Infinity;
    for (let pos = Math.max(4, nominal - window); pos <= Math.min(length - 4, nominal + window); pos++) {
      let ink = 0;
      if (axis === 'x') {
        for (let y = 6; y < height - 6; y += 2) {
          const idx = (y * width + pos) * 4;
          const d = colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
          if (d > 24) ink += d;
        }
      } else {
        for (let x = 6; x < width - 6; x += 2) {
          const idx = (pos * width + x) * 4;
          const d = colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
          if (d > 24) ink += d;
        }
      }
      if (ink < bestInk) {
        bestInk = ink;
        best = pos;
      }
    }
    cuts.push(best);
  }
  cuts.push(length);
  return cuts;
}

function measureOpaque(data, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let sumX = 0;
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a >= 32) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        sumX += x;
        count++;
      }
    }
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    centroidX: count > 0 ? sumX / count : width / 2,
  };
}

/**
 * Extract cells from a cols x rows strip and align each frame into a 192x208
 * transparent RGBA buffer pinned cleanly to FOOT_BASELINE_Y.
 */
async function extractStripFrames(stripPath, cols, rows, { yOffsets = [] } = {}) {
  const { data, info } = await sharp(stripPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const xCuts = findGridCuts(data, info.width, info.height, cols, 'x');
  const yCuts = findGridCuts(data, info.width, info.height, rows, 'y');

  const rawFrames = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const left = xCuts[c];
      const top = yCuts[r];
      const width = xCuts[c + 1] - left;
      const height = yCuts[r + 1] - top;
      const cell = await sharp(stripPath)
        .extract({ left, top, width, height })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const buf = Buffer.from(cell.data);
      floodFillOuterBg(buf, cell.info.width, cell.info.height, 26);
      const box = measureOpaque(buf, cell.info.width, cell.info.height);
      if (box.maxX <= box.minX || box.maxY <= box.minY) {
        throw new Error(`Empty cell (${r},${c}) in ${path.basename(stripPath)}`);
      }
      rawFrames.push({ buf, width: cell.info.width, height: cell.info.height, box });
    }
  }

  // Use median height across the strip so breathing/crouching preserves natural relative motion
  const heights = rawFrames.map((f) => f.box.maxY - f.box.minY + 1).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)];
  const baseScale = Math.min(TARGET_BODY_HEIGHT / medianH, (CELL_W - 14) / Math.max(...rawFrames.map((f) => f.box.maxX - f.box.minX + 1)));

  const aligned = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const f = rawFrames[i];
    const cropW = f.box.maxX - f.box.minX + 1;
    const cropH = f.box.maxY - f.box.minY + 1;
    const targetW = Math.max(1, Math.min(CELL_W - 8, Math.round(cropW * baseScale)));
    const targetH = Math.max(1, Math.min(CELL_H - 12, Math.round(cropH * baseScale)));

    const resized = await sharp(f.buf, {
      raw: { width: f.width, height: f.height, channels: 4 },
    })
      .extract({ left: f.box.minX, top: f.box.minY, width: cropW, height: cropH })
      .resize(targetW, targetH, { fit: 'inside' })
      .png()
      .toBuffer();

    const rMeta = await sharp(resized).metadata();
    const w = rMeta.width;
    const h = rMeta.height;
    const relCentroid = (f.box.centroidX - f.box.minX) / cropW;
    const dx = Math.max(4, Math.min(CELL_W - w - 4, Math.round(CELL_W / 2 - relCentroid * w)));
    const yOff = yOffsets[i] ?? 0;
    const dy = Math.max(4, Math.min(CELL_H - h - 4, Math.round(FOOT_BASELINE_Y - h + yOff)));

    const cellPng = await sharp({
      create: { width: CELL_W, height: CELL_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: resized, left: dx, top: dy }])
      .png()
      .toBuffer();

    aligned.push(cellPng);
  }
  return aligned;
}

async function flipFramesHorizontal(frames) {
  return Promise.all(frames.map((png) => sharp(png).flop().png().toBuffer()));
}

async function main() {
  const stripDir = process.argv[2];
  const outDir = process.argv[3];
  const qaOut = process.argv[4];
  if (!stripDir || !outDir) {
    throw new Error('Usage: node scripts/build-pet-sheet.mjs <stripDir> <outDir> [qaOutPath]');
  }

  fs.mkdirSync(outDir, { recursive: true });

  const rowDefs = [
    { key: 'idle', row: 0, file: 'strip-idle.png', cols: 3, rows: 2, durationMs: 1200, loop: true },
    { key: 'running-right', row: 1, file: 'strip-run-right.png', cols: 3, rows: 2, durationMs: 680, loop: true },
    { key: 'running-left', row: 2, mirrorOf: 'running-right', durationMs: 680, loop: true },
    { key: 'waving', row: 3, file: 'strip-wave.png', cols: 2, rows: 2, durationMs: 680, loop: false },
    {
      key: 'jumping',
      row: 4,
      file: 'strip-jump.png',
      cols: 3,
      rows: 2,
      durationMs: 780,
      loop: false,
      yOffsets: [2, -12, -22, -10, 2, 0],
    },
    { key: 'failed', row: 5, file: 'strip-failed.png', cols: 2, rows: 2, durationMs: 1100, loop: true },
    { key: 'waiting', row: 6, file: 'strip-waiting.png', cols: 2, rows: 2, durationMs: 1100, loop: true },
    { key: 'thinking', row: 7, file: 'strip-thinking.png', cols: 3, rows: 2, durationMs: 1080, loop: true },
  ];

  const extractedByKey = {};
  const composites = [];
  const manifestAnimations = {};

  for (const def of rowDefs) {
    let frames;
    if (def.mirrorOf) {
      frames = await flipFramesHorizontal(extractedByKey[def.mirrorOf]);
    } else {
      const stripPath = path.join(stripDir, def.file);
      frames = await extractStripFrames(stripPath, def.cols, def.rows, { yOffsets: def.yOffsets });
    }
    extractedByKey[def.key] = frames;
    manifestAnimations[def.key] = {
      row: def.row,
      frames: frames.length,
      durationMs: def.durationMs,
      loop: def.loop,
    };
    for (let col = 0; col < frames.length; col++) {
      composites.push({
        input: frames[col],
        left: col * CELL_W,
        top: def.row * CELL_H,
      });
    }
    console.log(`Row ${def.row} (${def.key}): ${frames.length} frames aligned`);
  }

  const sheetW = COLS * CELL_W;
  const sheetH = ROWS * CELL_H;
  const sheetPath = path.join(outDir, 'motuan-spritesheet.png');

  await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(sheetPath);

  const manifest = {
    name: '墨团',
    version: 'hatch-pet-v1-shijing',
    spritesheet: '/poetry/characters/motuan/motuan-spritesheet.png',
    cellWidth: CELL_W,
    cellHeight: CELL_H,
    columns: COLS,
    rows: ROWS,
    animations: manifestAnimations,
  };
  fs.writeFileSync(path.join(outDir, 'pet.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Saved ${sheetPath} (${sheetW}x${sheetH}) and pet.json`);

  if (qaOut) {
    // Render a warm rice-paper QA sheet with faint grid dividers for easy visual inspection
    const gridSvgLines = [];
    for (let c = 1; c < COLS; c++) {
      gridSvgLines.push(`<line x1="${c * CELL_W}" y1="0" x2="${c * CELL_W}" y2="${sheetH}" stroke="#dedfd7" stroke-width="1" />`);
    }
    for (let r = 1; r < ROWS; r++) {
      gridSvgLines.push(`<line x1="0" y1="${r * CELL_H}" x2="${sheetW}" y2="${r * CELL_H}" stroke="#dedfd7" stroke-width="1" />`);
    }
    const gridSvg = Buffer.from(
      `<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">${gridSvgLines.join('')}</svg>`,
    );
    await sharp({
      create: { width: sheetW, height: sheetH, channels: 4, background: { r: 246, g: 244, b: 239, alpha: 1 } },
    })
      .composite([
        { input: gridSvg, left: 0, top: 0 },
        { input: sheetPath, left: 0, top: 0 },
      ])
      .png({ compressionLevel: 9 })
      .toFile(qaOut);
    console.log(`Saved QA contact sheet to ${qaOut}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
