import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const sharp = require('sharp');

const CELL_W = 256;
const CELL_H = 320;
const COLS = 6;
const ROWS = 5;
const TARGET_HEIGHT = 296;
const HEM_BASELINE_Y = 314;

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** Flood-fill transparent background from perimeter only so white silk sleeves and scrolls stay opaque. */
function floodFillOuterBg(data, width, height, threshold = 22) {
  const samples = [];
  for (const [cx, cy] of [
    [2, 2],
    [width - 3, 2],
    [2, height - 3],
    [width - 3, height - 3],
  ]) {
    const idx = (cy * width + cx) * 4;
    if (data[idx + 3] > 200) samples.push([data[idx], data[idx + 1], data[idx + 2]]);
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

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pos = y * width + x;
      if (bgMask[pos]) continue;
      if (bgMask[pos - 1] || bgMask[pos + 1] || bgMask[pos - width] || bgMask[pos + width]) {
        const idx = pos * 4;
        const d = colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
        if (d < threshold * 1.85) {
          const alpha = Math.max(
            0,
            Math.min(255, Math.round(((d - threshold * 0.7) / (threshold * 1.15)) * 255)),
          );
          data[idx + 3] = Math.min(data[idx + 3], alpha);
        }
      }
    }
  }
}

/**
 * Find exact non-empty foreground bands along an axis by projecting non-white
 * pixels (ignoring a 6px outer margin to discard any 1px outer frame edge).
 * Merges tiny internal gaps (< minGap) so wispy hair strands stay attached to
 * their portrait, and returns exactly `expectedCount` clean [start, end] bands.
 */
function findForegroundBands(data, width, height, axis, rangeStart, rangeEnd, expectedCount, minGap = 12) {
  const length = axis === 'x' ? width : height;
  const pad = 6;
  const occupied = new Uint8Array(length);
  for (let pos = pad; pos < length - pad; pos++) {
    let fg = 0;
    if (axis === 'y') {
      for (let x = rangeStart; x < rangeEnd; x += 2) {
        const idx = (pos * width + x) * 4;
        if (colorDist(data[idx], data[idx + 1], data[idx + 2], 255, 255, 255) > 18) fg++;
      }
    } else {
      for (let y = rangeStart; y < rangeEnd; y += 2) {
        const idx = (y * width + pos) * 4;
        if (colorDist(data[idx], data[idx + 1], data[idx + 2], 255, 255, 255) > 18) fg++;
      }
    }
    if (fg >= 3) occupied[pos] = 1;
  }

  // Bridge tiny gaps < minGap inside a single character
  let i = pad;
  while (i < length - pad) {
    if (!occupied[i]) {
      let j = i;
      while (j < length - pad && !occupied[j]) j++;
      if (i > pad && j < length - pad && j - i < minGap) {
        for (let k = i; k < j; k++) occupied[k] = 1;
      }
      i = j;
    } else {
      i++;
    }
  }

  // Extract contiguous bands
  const bands = [];
  let start = -1;
  for (let pos = pad; pos < length - pad; pos++) {
    if (occupied[pos]) {
      if (start === -1) start = pos;
    } else if (start !== -1) {
      if (pos - start >= 40) bands.push([start, pos]);
      start = -1;
    }
  }
  if (start !== -1 && length - pad - start >= 40) bands.push([start, length - pad]);

  if (bands.length === expectedCount) {
    return bands.map(([s, e]) => [Math.max(0, s - 4), Math.min(length, e + 4)]);
  }

  // Fallback: pick midpoint cuts between uniform cells if figures touched
  const fallback = [];
  for (let idx = 0; idx < expectedCount; idx++) {
    fallback.push([Math.floor((length * idx) / expectedCount), Math.floor((length * (idx + 1)) / expectedCount)]);
  }
  return fallback;
}

/** Measure full bounding box + head-region centroid (top 40% of figure) to lock head position cleanly. */
function measurePortrait(data, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] >= 32) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const headBottomY = minY + Math.floor((maxY - minY) * 0.38);
  let headSumX = 0;
  let headCount = 0;
  for (let y = minY; y <= headBottomY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (data[(y * width + x) * 4 + 3] >= 32) {
        headSumX += x;
        headCount++;
      }
    }
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    headCenterX: headCount > 0 ? headSumX / headCount : (minX + maxX) / 2,
  };
}

async function extractPortraitFrames(stripPath, cols, rows) {
  const { data, info } = await sharp(stripPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rowBands = findForegroundBands(data, info.width, info.height, 'y', 8, info.width - 8, rows, 10);

  const rawFrames = [];
  for (let r = 0; r < rows; r++) {
    const [top, bottom] = rowBands[r];
    const colBands = findForegroundBands(data, info.width, info.height, 'x', top, bottom, cols, 14);
    for (let c = 0; c < cols; c++) {
      const [left, right] = colBands[c];
      const width = right - left;
      const height = bottom - top;
      const cell = await sharp(stripPath)
        .extract({ left, top, width, height })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const buf = Buffer.from(cell.data);
      floodFillOuterBg(buf, cell.info.width, cell.info.height, 22);
      const box = measurePortrait(buf, cell.info.width, cell.info.height);
      if (box.maxX <= box.minX || box.maxY <= box.minY) {
        throw new Error(`Empty cell (${r},${c}) in ${path.basename(stripPath)}`);
      }
      rawFrames.push({ buf, width: cell.info.width, height: cell.info.height, box });
    }
  }

  const heights = rawFrames.map((f) => f.box.maxY - f.box.minY + 1).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)];
  const maxW = Math.max(...rawFrames.map((f) => f.box.maxX - f.box.minX + 1));
  const baseScale = Math.min(TARGET_HEIGHT / medianH, (CELL_W - 10) / maxW);

  // Target head X slightly left-of-center (47%) so right-side gesturing hand / fan never clips
  const targetHeadX = Math.round(CELL_W * 0.46);

  const aligned = [];
  for (const f of rawFrames) {
    const cropW = f.box.maxX - f.box.minX + 1;
    const cropH = f.box.maxY - f.box.minY + 1;
    const targetW = Math.max(1, Math.min(CELL_W - 4, Math.round(cropW * baseScale)));
    const targetH = Math.max(1, Math.min(CELL_H - 8, Math.round(cropH * baseScale)));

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
    const relHeadX = (f.box.headCenterX - f.box.minX) / cropW;
    const dx = Math.max(2, Math.min(CELL_W - w - 2, Math.round(targetHeadX - relHeadX * w)));
    const dy = Math.max(4, Math.min(CELL_H - h - 2, Math.round(HEM_BASELINE_Y - h)));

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

async function main() {
  const stripDir = process.argv[2];
  const outDir = process.argv[3];
  const qaOut = process.argv[4];
  if (!stripDir || !outDir) {
    throw new Error('Usage: node scripts/build-yunjian-sheet.mjs <stripDir> <outDir> [qaOutPath]');
  }

  fs.mkdirSync(outDir, { recursive: true });

  const rowDefs = [
    { key: 'idle', row: 0, file: 'strip-idle.png', cols: 3, rows: 2, durationMs: 2400, loop: true },
    { key: 'lecturing', row: 1, file: 'strip-lecturing.png', cols: 3, rows: 2, durationMs: 1650, loop: true },
    { key: 'listening', row: 2, file: 'strip-listening.png', cols: 2, rows: 2, durationMs: 2200, loop: true },
    { key: 'annotating', row: 3, file: 'strip-annotating.png', cols: 3, rows: 2, durationMs: 1850, loop: true },
    { key: 'smiling', row: 4, file: 'strip-smiling.png', cols: 2, rows: 2, durationMs: 1350, loop: false },
  ];

  const composites = [];
  const manifestAnimations = {};

  for (const def of rowDefs) {
    const frames = await extractPortraitFrames(path.join(stripDir, def.file), def.cols, def.rows);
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
  const sheetPath = path.join(outDir, 'yunjian-female-spritesheet.png');

  await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(sheetPath);

  const manifest = {
    name: '云间先生',
    variant: 'female',
    version: 'hatch-pet-portrait-v1-shijing',
    spritesheet: '/poetry/characters/yunjian/yunjian-female-spritesheet.png',
    cellWidth: CELL_W,
    cellHeight: CELL_H,
    columns: COLS,
    rows: ROWS,
    animations: manifestAnimations,
  };
  fs.writeFileSync(path.join(outDir, 'pet.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Saved ${sheetPath} (${sheetW}x${sheetH}) and pet.json`);

  if (qaOut) {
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
