import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Assemble reviewed, individually generated poses; never modify the original artwork.
const input = process.argv[2];
if (!input) throw new Error('Pass the folder containing pose-1.png through pose-8.png');
const output = path.resolve('public/poetry/characters/traveler');
await mkdir(output, { recursive: true });
const frames = [];
for (let frame = 1; frame <= 8; frame++) {
  const { data, info } = await sharp(await readFile(path.join(input, `pose-${frame}.png`)))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = 0, bottom = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * 4;
    const spill = data[i + 1] - Math.max(data[i], data[i + 2]);
    const key = Math.max(0, Math.min(1, (spill - 20) / 42));
    data[i + 3] = Math.round(data[i + 3] * (1 - key * key * (3 - 2 * key)));
    if (data[i + 3] < 8) data[i + 3] = 0;
    if (data[i + 3] < 255) data[i + 1] = Math.min(data[i + 1], Math.max(data[i], data[i + 2]) + 12);
    if (data[i + 3] > 16) {
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  if (right <= left || bottom <= top) throw new Error(`Empty pose ${frame}`);
  const figure = await sharp(data, { raw: info })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .resize({ height: 224 }).png().toBuffer();
  const size = await sharp(figure).metadata();
  if (size.width > 264) throw new Error(`Pose ${frame} exceeds the reserved frame width`);
  const cell = await sharp({ create: { width: 280, height: 256, channels: 4, background: '#00000000' } })
    .composite([{ input: figure, left: Math.round((280 - size.width) / 2), top: 20 }])
    .png().toBuffer();
  frames.push(cell);
}
await sharp({ create: { width: 2240, height: 256, channels: 4, background: '#00000000' } })
  .composite(frames.map((input, index) => ({ input, left: index * 280, top: 0 })))
  .webp({ quality: 90, alphaQuality: 100 }).toFile(path.join(output, 'scholar-walk-v2-strip.webp'));
// A light contact sheet makes silhouette and baseline review possible at map scale.
await sharp({ create: { width: 1120, height: 512, channels: 4, background: '#f5efdf' } })
  .composite(frames.map((input, index) => ({ input, left: (index % 4) * 280, top: Math.floor(index / 4) * 256 })))
  .png().toFile(path.join(input, 'review-transparent.png'));
await writeFile(path.join(input, 'assembly.json'), JSON.stringify({ frames: 8, cell: [280, 256], footBaseline: 244, output: path.join(output, 'scholar-walk-v2-strip.webp') }, null, 2));
console.log('Prepared scholar-walk-v2-strip.webp: 8 frames, transparent, aligned baseline');
