'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useContext,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import styles from './gallery.module.css';
import { WindowCover } from '@/components/poetry/paper-window';
import { POETS_ENTRANCE_REPLAY_EVENT } from '@/lib/poetry/gallery-events';

type Entry = {
  id: string;
  name: string;
  desktop: [number, number];
  phone: [number, number];
  href: string;
};

const ERA_MOTIF: Record<string, string> = {
  xianqin: '墨滴晕染',
  qinhan: '朱砂落印',
  weijin: '云纹轻度',
  suitang: '彩带掠卷',
  wudai: '墨点聚章',
  songyuan: '青绿推波',
  mingqing: '暖页逐展',
};

const CLIMAX_MS = 780;
const CALM_CLIMAX_MS = 600;
const SAFETY_RESET_MS = 10000;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function easeOutQuart(t: number) {
  return 1 - (1 - t) ** 4;
}

function easeInOutSine(t: number) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function wash(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rgb: string,
  opacity: number,
  flat = 1,
) {
  const safeRadius = Math.max(1, radius);
  pen.save();
  pen.translate(x, y);
  pen.scale(1, flat);
  const gradient = pen.createRadialGradient(0, 0, 0, 0, 0, safeRadius);
  gradient.addColorStop(0, `rgba(${rgb},${opacity})`);
  gradient.addColorStop(0.54, `rgba(${rgb},${opacity * 0.42})`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  pen.fillStyle = gradient;
  pen.fillRect(-safeRadius, -safeRadius, safeRadius * 2, safeRadius * 2);
  pen.restore();
}

function paintXianqin(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  p: number,
) {
  const spread = easeOutCubic(p);
  const r = size * (0.12 + 0.56 * spread);
  // Deep pine-soot Xuan-paper ink bloom
  wash(pen, x, y, r * 1.05, '24,30,27', 0.84, 0.86);
  wash(pen, x + r * 0.08, y - r * 0.05, r * 0.72, '52,45,35', 0.54, 0.92);

  // Concentric dry-brush ink rings spreading outward
  for (let ring = 0; ring < 3; ring++) {
    const ringProgress = clamp((p - ring * 0.1) / 0.82, 0, 1);
    if (ringProgress <= 0) continue;
    const rr = size * (0.09 + (0.28 + ring * 0.14) * easeOutCubic(ringProgress));
    pen.beginPath();
    pen.ellipse(x, y, rr, rr * 0.84, ring * 0.45, 0, Math.PI * 2);
    pen.strokeStyle = `rgba(34,39,35,${(1 - ringProgress * 0.65) * 0.48})`;
    pen.lineWidth = 2.6 - ring * 0.55;
    pen.stroke();
  }

  // Branching satellite ink droplets blooming into paper fiber
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.39996 + 0.35;
    const delay = (i % 5) * 0.05;
    const dp = easeOutCubic(clamp((p - delay) / (1 - delay), 0, 1));
    if (dp <= 0) continue;
    const dist = r * (0.36 + (i % 4) * 0.16) * dp;
    const dx = x + Math.cos(angle) * dist;
    const dy = y + Math.sin(angle) * dist * 0.78;
    const dropR = r * (0.09 + (i % 3) * 0.048) * (0.5 + 0.5 * dp);
    wash(pen, dx, dy, dropR, i % 3 === 0 ? '48,43,35' : '22,27,24', 0.62, 0.78);
  }
}

function paintQinhan(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  p: number,
) {
  const stamp = easeOutQuart(clamp(p / 0.62, 0, 1));
  const echo = easeOutCubic(clamp((p - 0.16) / 0.84, 0, 1));
  const r = size * (0.14 + 0.46 * easeOutCubic(p));

  // Warm cinnabar pigment aura
  wash(pen, x, y, r * 1.15, '166,56,40', 0.58, 0.9);
  wash(pen, x, y, r * 0.56, '214,132,74', 0.32, 0.92);

  // Expanding echo seal frames
  pen.save();
  pen.translate(x, y);
  pen.rotate(-0.055);
  for (let ring = 0; ring < 2; ring++) {
    const edge = size * (0.17 + (0.24 + ring * 0.085) * echo);
    pen.strokeStyle = `rgba(155,54,40,${(1 - echo * 0.55) * (0.65 - ring * 0.2)})`;
    pen.lineWidth = 2.4 - ring * 0.7;
    pen.strokeRect(-edge / 2, -edge / 2, edge, edge);
  }

  // Primary carved Han cinnabar seal stamp with crisp settle
  const settle = 1.24 - 0.24 * stamp;
  const edge = size * 0.25 * settle;
  const inner = edge * 0.82;
  pen.fillStyle = `rgba(148,49,38,${0.18 * stamp})`;
  pen.fillRect(-edge / 2, -edge / 2, edge, edge);
  pen.strokeStyle = '#993a2d';
  pen.lineWidth = 4.2;
  pen.strokeRect(-edge / 2, -edge / 2, edge, edge);
  pen.strokeStyle = '#c95a3f';
  pen.lineWidth = 1.8;
  pen.strokeRect(-inner / 2, -inner / 2, inner, inner);

  // Carved corner notch ticks
  const tick = edge * 0.12;
  pen.strokeStyle = '#8b3528';
  pen.lineWidth = 2.4;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      pen.beginPath();
      pen.moveTo((sx * inner) / 2, (sy * inner) / 2 - sy * tick);
      pen.lineTo((sx * inner) / 2, (sy * inner) / 2);
      pen.lineTo((sx * inner) / 2 - sx * tick, (sy * inner) / 2);
      pen.stroke();
    }
  }

  // Embossed seal inscription inside stamp
  pen.fillStyle = `rgba(139,46,35,${0.92 * stamp})`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = `700 ${Math.round(edge * 0.34)}px "STXingkai", "KaiTi", "STKaiti", serif`;
  pen.fillText('秦汉', 0, edge * 0.02);
  pen.restore();

  // Trailing vermilion dust flecks around the seal
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + 0.2;
    const dist = size * (0.14 + 0.24 * echo) * (0.82 + (i % 3) * 0.14);
    pen.fillStyle = i % 2 === 0 ? 'rgba(176,66,46,0.72)' : 'rgba(222,164,86,0.75)';
    pen.beginPath();
    pen.arc(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, 1.8 + (i % 3), 0, Math.PI * 2);
    pen.fill();
  }
}

function paintWeijin(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  size: number,
  p: number,
) {
  const glide = easeOutCubic(p);
  const span = Math.max(width, size * 1.4);
  const direction = x < width * 0.5 ? 1 : -1;

  // Three parallax mineral-cloud layers echoing the Dunhuang mural's azurite & malachite clouds
  const layers = [
    { offsetY: -size * 0.14, speed: 0.58, rgb: '76,102,114', alpha: 0.54, scale: 0.42 },
    { offsetY: size * 0.02, speed: 0.85, rgb: '95,124,116', alpha: 0.58, scale: 0.48 },
    { offsetY: size * 0.12, speed: 1.08, rgb: '248,240,220', alpha: 0.86, scale: 0.34 },
  ];

  for (const [layerIdx, layer] of layers.entries()) {
    const shift = direction * span * 0.42 * glide * layer.speed;
    for (let i = -3; i <= 4; i++) {
      const cx = x + shift + i * size * 0.26 * direction;
      const cy = clamp(
        y + layer.offsetY + Math.sin(i * 1.45 + layerIdx) * size * 0.08,
        height * 0.08,
        height * 0.94,
      );
      wash(pen, cx, cy, size * layer.scale * (0.65 + 0.35 * glide), layer.rgb, layer.alpha, 0.42);
    }
  }

  // Graceful scrolled cloud-rib lines sweeping across the mist
  const scrollColors = ['rgba(61,88,98,0.68)', 'rgba(104,132,122,0.62)', 'rgba(255,248,230,0.88)'];
  for (let band = 0; band < 3; band++) {
    const drift = direction * span * (0.28 + band * 0.16) * glide;
    const baseY = clamp(y + (band - 1) * size * 0.11, height * 0.16, height * 0.9);
    const startX = x - direction * size * 0.45 + drift;
    const endX = startX + direction * size * (0.95 + band * 0.18);
    const grad = pen.createLinearGradient(startX, baseY, endX, baseY);
    grad.addColorStop(0, 'rgba(61,88,98,0)');
    grad.addColorStop(0.22, scrollColors[band]);
    grad.addColorStop(0.84, scrollColors[band]);
    grad.addColorStop(1, 'rgba(255,248,230,0)');

    pen.save();
    pen.beginPath();
    pen.moveTo(startX, baseY + size * 0.04);
    pen.bezierCurveTo(
      startX + (endX - startX) * 0.32,
      baseY - size * (0.11 - band * 0.015),
      startX + (endX - startX) * 0.68,
      baseY + size * (0.09 + band * 0.015),
      endX,
      baseY - size * 0.03,
    );
    pen.strokeStyle = grad;
    pen.lineCap = 'round';
    pen.lineWidth = 4.8 - band * 1.1;
    pen.stroke();

    // Small cloud curl at the leading head
    const curlR = size * (0.036 - band * 0.005);
    pen.beginPath();
    pen.arc(
      endX - direction * curlR * 0.4,
      baseY - size * 0.03 + curlR * 0.6,
      curlR,
      direction > 0 ? -Math.PI * 0.65 : Math.PI * 0.35,
      direction > 0 ? Math.PI * 0.95 : Math.PI * 1.95,
    );
    pen.strokeStyle = scrollColors[band];
    pen.lineWidth = 2.4 - band * 0.4;
    pen.stroke();
    pen.restore();
  }
}

function paintSuitang(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  size: number,
  p: number,
) {
  const sweep = easeOutCubic(p);
  const direction = x > width * 0.5 ? -1 : 1;
  const reach = Math.max(width * 0.92, size * 1.45);

  // Luminous golden-ochre aura radiating from the Feitian's raised hand
  wash(pen, x, y, size * (0.2 + 0.55 * sweep), '226,174,80', 0.62, 0.85);
  wash(pen, x + direction * reach * 0.28 * sweep, y + height * 0.08 * sweep, size * 0.42, '166,76,56', 0.28, 0.52);

  // Five Dunhuang silk ribbons flowing smoothly from the clicked dynasty across the mural
  const ribbons = [
    { rgb: '59,115,98', width: 11, yOff: -0.05, wave: 0.24, delay: 0.0 },
    { rgb: '168,71,53', width: 9.2, yOff: 0.02, wave: -0.2, delay: 0.04 },
    { rgb: '216,160,63', width: 7.4, yOff: 0.075, wave: 0.17, delay: 0.08 },
    { rgb: '63,106,126', width: 6.2, yOff: -0.095, wave: -0.15, delay: 0.11 },
    { rgb: '255,242,204', width: 3.2, yOff: 0.005, wave: 0.21, delay: 0.06 },
  ];

  for (const ribbon of ribbons) {
    const rp = easeOutCubic(clamp((p - ribbon.delay) / (1 - ribbon.delay), 0, 1));
    if (rp <= 0) continue;
    const x0 = x - direction * size * 0.14;
    const y0 = y + size * ribbon.yOff;
    const x1 = x0 + direction * reach * 0.34;
    const y1 = clamp(y0 + size * ribbon.wave * 1.15, height * 0.06, height * 0.94);
    const x2 = x0 + direction * reach * 0.7;
    const y2 = clamp(y0 - size * ribbon.wave * 0.95, height * 0.06, height * 0.94);
    const x3 = x0 + direction * reach * 1.08;
    const y3 = clamp(y0 + size * (ribbon.wave * 0.55 + 0.12), height * 0.08, height * 0.92);

    const approxLen = reach * 1.42;
    const drawn = approxLen * rp;
    const tailFade = approxLen * Math.max(0, rp - 0.82) * 0.65;
    const strokeW = ribbon.width * (0.72 + 0.28 * Math.sin(Math.PI * rp));

    const grad = pen.createLinearGradient(x0, y0, x3, y3);
    grad.addColorStop(0, `rgba(${ribbon.rgb},0.12)`);
    grad.addColorStop(0.16, `rgba(${ribbon.rgb},0.88)`);
    grad.addColorStop(0.76, `rgba(${ribbon.rgb},0.82)`);
    grad.addColorStop(1, `rgba(${ribbon.rgb},0.06)`);

    const haloGrad = pen.createLinearGradient(x0, y0, x3, y3);
    haloGrad.addColorStop(0, `rgba(${ribbon.rgb},0.04)`);
    haloGrad.addColorStop(0.2, `rgba(${ribbon.rgb},0.26)`);
    haloGrad.addColorStop(0.8, `rgba(${ribbon.rgb},0.2)`);
    haloGrad.addColorStop(1, `rgba(${ribbon.rgb},0)`);

    pen.save();
    pen.beginPath();
    pen.moveTo(x0, y0);
    pen.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    pen.lineCap = 'round';
    pen.setLineDash([Math.max(1, drawn - tailFade), approxLen * 2]);
    pen.lineDashOffset = -tailFade;

    // Translucent silk mist halo
    pen.strokeStyle = haloGrad;
    pen.lineWidth = strokeW * 2.5;
    pen.stroke();

    // Feathered mineral-pigment silk band
    pen.strokeStyle = grad;
    pen.lineWidth = strokeW;
    pen.shadowColor = 'rgba(232,184,96,0.42)';
    pen.shadowBlur = 10;
    pen.stroke();
    pen.restore();
  }

  // Gold-leaf sparkles drifting along the Dunhuang silk stream
  for (let i = 0; i < 28; i++) {
    const t = clamp(sweep * 1.12 - (i % 9) * 0.075, 0, 1);
    if (t <= 0) continue;
    const sx = x + direction * reach * 0.96 * t;
    const sy =
      y +
      Math.sin(t * Math.PI * 2.2 + i * 0.85) * size * (0.12 + (i % 4) * 0.035) +
      ((i % 5) - 2) * size * 0.022;
    const rad = (1.6 + (i % 3) * 1.1) * Math.sin(Math.PI * t);
    if (rad <= 0.2) continue;
    pen.fillStyle = i % 3 === 0 ? 'rgba(255,244,206,0.95)' : 'rgba(218,162,64,0.88)';
    pen.beginPath();
    pen.arc(sx, sy, rad, 0, Math.PI * 2);
    pen.fill();
  }
}

function paintWudai(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  p: number,
) {
  const gather = easeOutCubic(p);
  const maxDist = size * 0.62;

  // 88 mineral-ink, cinnabar, and antique-gold flecks spiraling INWARD to converge at the anchor
  for (let i = 0; i < 88; i++) {
    const baseAngle = i * 2.39996;
    const swirl = baseAngle + (1 - gather) * (i % 2 === 0 ? 0.85 : -0.65);
    const orbit = (0.28 + ((i * 7) % 13) / 11) * maxDist;
    const dist = (1 - gather) * orbit;
    const prevDist = Math.min(orbit, dist + size * 0.055 * (1 - gather * 0.6));
    const px = x + Math.cos(swirl) * dist;
    const py = y + Math.sin(swirl) * dist * 0.82;
    const tx = x + Math.cos(swirl + 0.08) * prevDist;
    const ty = y + Math.sin(swirl + 0.08) * prevDist * 0.82;

    const palette =
      i % 5 === 0
        ? 'rgba(148,60,44,0.86)'
        : i % 3 === 0
          ? 'rgba(182,134,58,0.85)'
          : 'rgba(34,42,38,0.86)';

    pen.beginPath();
    pen.moveTo(tx, ty);
    pen.lineTo(px, py);
    pen.strokeStyle = palette;
    pen.lineWidth = 1.4 + (i % 3) * 0.75;
    pen.lineCap = 'round';
    pen.stroke();

    pen.fillStyle = palette;
    pen.beginPath();
    pen.arc(px, py, 1.8 + (i % 3) * 0.9, 0, Math.PI * 2);
    pen.fill();
  }

  // Focal convergence bloom as the ink flecks gather into a single mark
  const core = easeOutCubic(clamp((p - 0.32) / 0.68, 0, 1));
  if (core > 0) {
    wash(pen, x, y, size * (0.06 + 0.24 * core), '35,41,38', 0.72 * core, 0.9);
    wash(pen, x, y, size * (0.04 + 0.16 * core), '165,64,46', 0.56 * core, 0.9);
    pen.beginPath();
    pen.arc(x, y, size * (0.04 + 0.15 * core), 0, Math.PI * 2);
    pen.strokeStyle = `rgba(222,175,92,${(1 - core * 0.45) * 0.85})`;
    pen.lineWidth = 2.2;
    pen.stroke();
  }
}

function paintSongyuan(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  p: number,
) {
  const spread = easeOutCubic(p);
  const r = size * (0.14 + 0.62 * spread);

  // Translucent Song-celadon water surface wash
  wash(pen, x, y, r * 1.05, '62,115,105', 0.64, 0.44);
  wash(pen, x, y, r * 0.62, '106,154,142', 0.42, 0.36);

  // Seven expanding celadon & warm gilded-reflection elliptical water ripples
  for (let i = 0; i < 7; i++) {
    const wave = easeOutCubic(clamp((p - i * 0.06) / 0.82, 0, 1));
    if (wave <= 0) continue;
    const rx = size * (0.08 + (0.16 + i * 0.105) * wave);
    const ry = rx * (0.24 + (i % 2) * 0.03);
    pen.beginPath();
    pen.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    pen.strokeStyle =
      i % 3 === 0
        ? `rgba(52,102,92,${(1 - wave * 0.5) * 0.85})`
        : i % 3 === 1
          ? `rgba(104,152,138,${(1 - wave * 0.45) * 0.78})`
          : `rgba(214,166,82,${(1 - wave * 0.5) * 0.82})`;
    pen.lineWidth = 2.8 - i * 0.25;
    pen.stroke();
  }

  // Subtle horizontal water-reflection glints across the ripples
  for (let g = 0; g < 16; g++) {
    const angle = (g / 16) * Math.PI * 2 + 0.4;
    const dist = r * (0.22 + (g % 5) * 0.16);
    const gx = x + Math.cos(angle) * dist;
    const gy = y + Math.sin(angle) * dist * 0.26;
    const len = size * (0.025 + (g % 3) * 0.015) * (0.4 + 0.6 * spread);
    pen.beginPath();
    pen.moveTo(gx - len, gy);
    pen.lineTo(gx + len, gy);
    pen.strokeStyle = g % 2 === 0 ? 'rgba(252,238,198,0.84)' : 'rgba(92,142,130,0.62)';
    pen.lineWidth = 1.6;
    pen.stroke();
  }
}

function paintMingqing(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  size: number,
  p: number,
) {
  // Accordion-fold (经折装) classical book leaves unfolding one by one inward from the clicked anchor
  const leafCount = 7;
  const leafW = clamp(size * 0.165, 58, 128);
  const leafH = leafW * 1.72;
  const stepX = leafW * 0.84;
  const dir = x > width * 0.55 ? -1 : 1;
  const startX = clamp(x, leafW * 0.7, width - leafW * 0.7);
  const centerY = clamp(y, leafH * 0.62, height - leafH * 0.58);

  // Soft warm amber glow behind the unfolding pages
  wash(pen, startX + dir * stepX * 2.2 * easeOutCubic(p), centerY, size * 0.52, '182,130,68', 0.34, 0.72);

  for (let i = 0; i < leafCount; i++) {
    const delay = i * 0.085;
    const lp = easeOutCubic(clamp((p - delay) / 0.48, 0, 1));
    if (lp <= 0) continue;

    const foldWidth = Math.max(2, leafW * lp);
    const cx = startX + dir * i * stepX;
    const left = dir < 0 ? cx - foldWidth : cx;
    const top = centerY - leafH / 2 + Math.sin(i * 0.65) * 6;

    pen.save();
    pen.globalAlpha *= clamp(lp * 1.15, 0, 1);

    // Subtle paper drop shadow
    pen.fillStyle = 'rgba(54,36,18,0.16)';
    pen.fillRect(left + 4, top + 6, foldWidth, leafH);

    // Antique Xuan-paper leaf body with alternating accordion light/shade
    const grad = pen.createLinearGradient(left, top, left + foldWidth, top);
    if (i % 2 === 0) {
      grad.addColorStop(0, '#fbf4e2');
      grad.addColorStop(1, '#e8d4ab');
    } else {
      grad.addColorStop(0, '#e3cb9d');
      grad.addColorStop(1, '#f7ecd3');
    }
    pen.fillStyle = grad;
    pen.fillRect(left, top, foldWidth, leafH);

    // Outer and inner classical woodblock book frames (框栏)
    pen.strokeStyle = '#8b6639';
    pen.lineWidth = 1.6;
    pen.strokeRect(left, top, foldWidth, leafH);
    if (foldWidth > 22) {
      pen.strokeStyle = 'rgba(139,102,57,0.52)';
      pen.lineWidth = 1;
      pen.strokeRect(left + 6, top + 8, foldWidth - 12, leafH - 16);

      // Subtle vertical classical text-column rulings (乌丝栏)
      const cols = 3;
      for (let c = 1; c < cols; c++) {
        const rx = left + 6 + ((foldWidth - 12) * c) / cols;
        pen.beginPath();
        pen.moveTo(rx, top + 9);
        pen.lineTo(rx, top + leafH - 9);
        pen.strokeStyle = 'rgba(139,102,57,0.22)';
        pen.stroke();
      }

      // Miniature cinnabar collector seal mark
      pen.fillStyle = 'rgba(155,58,44,0.78)';
      pen.fillRect(left + foldWidth - 15, top + leafH - 18, 6, 6);
    }
    pen.restore();
  }
}

function paintEraEffect(
  pen: CanvasRenderingContext2D,
  era: string,
  x: number,
  y: number,
  width: number,
  height: number,
  progress: number,
  holdElapsed: number,
) {
  const size = Math.min(width, height);
  // Crisp rise to full vivid pigment contrast, transitioning smoothly into a warm Xuan-paper loading veil
  const entry = easeOutCubic(clamp(progress / 0.16, 0, 1));
  const holdPulse = holdElapsed > 0 ? 0.52 + 0.08 * Math.sin(holdElapsed / 340) : 1;
  const motifAlpha =
    progress < 0.8
      ? entry
      : (1 - easeInOutSine((progress - 0.8) / 0.2) * 0.44) * holdPulse;

  pen.save();
  pen.globalAlpha = motifAlpha;
  switch (era) {
    case 'xianqin':
      paintXianqin(pen, x, y, size, progress);
      break;
    case 'qinhan':
      paintQinhan(pen, x, y, size, progress);
      break;
    case 'weijin':
      paintWeijin(pen, x, y, width, height, size, progress);
      break;
    case 'suitang':
      paintSuitang(pen, x, y, width, height, size, progress);
      break;
    case 'wudai':
      paintWudai(pen, x, y, size, progress);
      break;
    case 'songyuan':
      paintSongyuan(pen, x, y, size, progress);
      break;
    case 'mingqing':
      paintMingqing(pen, x, y, width, height, size, progress);
      break;
  }
  pen.restore();

  // Silky Xuan-paper dissolve veil during late climax & continuous loading hold
  if (progress > 0.58) {
    const veilProgress = easeInOutSine(clamp((progress - 0.58) / 0.42, 0, 1));
    const holdBoost = holdElapsed > 0 ? Math.min(0.18, holdElapsed / 1600) : 0;
    const veilAlpha = veilProgress * 0.52 + holdBoost;
    const maxR = Math.hypot(width, height);
    const veil = pen.createRadialGradient(x, y, 0, x, y, maxR * (0.35 + 0.72 * veilProgress));
    veil.addColorStop(0, `rgba(252,250,244,${veilAlpha})`);
    veil.addColorStop(0.65, `rgba(247,243,233,${veilAlpha * 0.88})`);
    veil.addColorStop(1, `rgba(247,243,233,${veilAlpha * 0.68})`);
    pen.fillStyle = veil;
    pen.fillRect(0, 0, width, height);
  }
}

export function GalleryEntrance({ chapters }: { chapters: Entry[] }) {
  const cover = useContext(WindowCover);
  const router = useRouter();
  const [, startNavigation] = useTransition();
  const mural = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLImageElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);
  const resetTimer = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const prefetched = useRef<Set<string>>(new Set());
  const [activeEntry, setActiveEntry] = useState<Entry | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [artReady, setArtReady] = useState(false);
  const [restartingIntro, setRestartingIntro] = useState(false);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frames: number[] = [];
    const replay = () => {
      if (window.location.pathname !== '/poets') return;
      frames.forEach(cancelAnimationFrame);
      frames.length = 0;
      setRestartingIntro(true);
      // Paint the initial paper state before reinstating the CSS animations.
      frames.push(requestAnimationFrame(() => {
        frames.push(requestAnimationFrame(() => setRestartingIntro(false)));
      }));
    };
    window.addEventListener(POETS_ENTRANCE_REPLAY_EVENT, replay);
    return () => {
      window.removeEventListener(POETS_ENTRANCE_REPLAY_EVENT, replay);
      frames.forEach(cancelAnimationFrame);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const image = art.current;
    // A cached image can finish before hydration attaches its load handler.
    if (image?.complete && image.naturalWidth > 0) {
      void image.decode().catch(() => {}).then(() => { if (active) setArtReady(true); });
    }
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  function clearTransition() {
    cancelAnimationFrame(frame.current);
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    activeIdRef.current = null;
    setActiveEntry(null);
    const canvas = overlay.current;
    if (canvas) {
      delete canvas.dataset.effect;
      const pen = canvas.getContext('2d');
      pen?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && activeIdRef.current) {
        clearTransition();
      }
    };
    const onPageHide = () => {
      cancelAnimationFrame(frame.current);
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
        resetTimer.current = null;
      }
    };
    window.addEventListener('keydown', onEscape);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('keydown', onEscape);
      window.removeEventListener('pagehide', onPageHide);
      cancelAnimationFrame(frame.current);
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
        resetTimer.current = null;
      }
    };
  }, []);

  function warm(href: string) {
    if (prefetched.current.has(href)) return;
    prefetched.current.add(href);
    router.prefetch(href);
  }

  function open(event: MouseEvent<HTMLAnchorElement>, entry: Entry) {
    if (
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const canvas = overlay.current;
    const bounds = mural.current?.getBoundingClientRect();
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen || !bounds?.width || !bounds.height) return;

    event.preventDefault();
    if (activeIdRef.current === entry.id) return;

    cancelAnimationFrame(frame.current);
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }

    warm(entry.href);
    activeIdRef.current = entry.id;
    setActiveEntry(entry);

    const sign = event.currentTarget.getBoundingClientRect();
    const x = sign.left + sign.width / 2 - bounds.left;
    const y = sign.top + sign.height / 2 - bounds.top;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(bounds.width * density);
    canvas.height = Math.ceil(bounds.height * density);
    canvas.dataset.effect = entry.id;
    pen.setTransform(density, 0, 0, density, 0, 0);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const climaxMs = reducedMotion ? CALM_CLIMAX_MS : CLIMAX_MS;
    let started = -1;
    let pushed = false;

    resetTimer.current = window.setTimeout(() => {
      clearTransition();
    }, SAFETY_RESET_MS);

    function draw(now: number) {
      if (activeIdRef.current !== entry.id) return;
      if (started < 0) started = now;
      const elapsed = Math.max(0, now - started);
      const progress = Math.min(1, elapsed / climaxMs);
      const holdElapsed = Math.max(0, elapsed - climaxMs);

      pen!.clearRect(0, 0, bounds!.width, bounds!.height);
      paintEraEffect(pen!, entry.id, x, y, bounds!.width, bounds!.height, progress, holdElapsed);

      if (progress >= 1 && !pushed) {
        pushed = true;
        startNavigation(() => {
          router.push(entry.href);
        });
      }

      // Keep gently breathing until the dynasty chapter mounts and unmounts this view
      if (holdElapsed < SAFETY_RESET_MS) {
        frame.current = requestAnimationFrame(draw);
      }
    }

    frame.current = requestAnimationFrame(draw);
  }

  return (
    <main className={styles.shell} lang="zh-CN">
      <h1 className="sr-only">诗人列传 · 飞天朝代总卷</h1>
      <div
        ref={mural}
        className={styles.mural}
        data-art-ready={artReady && cover !== 'covered' && !restartingIntro}
        data-transitioning={activeEntry ? 'true' : undefined}
        data-era={activeEntry?.id}
      >
        <Image
          ref={art}
          unoptimized
          src="/poetry/poet-gallery/apsara.webp"
          alt="暖宣纸色敦煌飞天，长带环绕云纹"
          fill
          loading="eager"
          sizes="100vw"
          className={styles.muralArt}
          onLoad={() => setArtReady(true)}
          onError={() => setArtReady(true)}
        />
        <div className={styles.searchDock} data-open={searchOpen} onKeyDown={(event) => {
          if (event.key === 'Escape' && searchOpen) {
            setSearchOpen(false);
            searchToggle.current?.focus({ preventScroll: true });
          }
        }}>
        <div id="poet-global-search" className={styles.searchReveal} aria-hidden={!searchOpen} inert={!searchOpen}>
        <div className={styles.searchClip}>
        <form action="/poets" method="get" role="search" aria-label="历代诗人搜索" className={styles.entranceSearch}>
          <input type="hidden" name="mode" value="people" />
          <Search size={18} aria-hidden="true" className={styles.entranceSearchIcon} />
          <input ref={searchInput} type="search" name="q" maxLength={80} aria-label="搜索历代诗人" placeholder="搜诗人姓名、字号或小传关键词…" />
          <button type="submit">寻人</button>
          <Link href="/poets?mode=people" prefetch={false} className={styles.allPoetsLink}>全部诗人 <ArrowRight size={16} aria-hidden="true" /></Link>
        </form>
        </div>
        </div>
        <button ref={searchToggle} type="button" className={styles.searchToggle} aria-expanded={searchOpen} aria-controls="poet-global-search" aria-label={searchOpen ? '向上收起诗人搜索' : '展开诗人搜索'} onClick={() => setSearchOpen(!searchOpen)}>
          {searchOpen ? <ChevronUp size={16} aria-hidden="true" /> : <><Search size={14} aria-hidden="true" /><span>寻人</span><ChevronDown size={14} aria-hidden="true" /></>}
        </button>
        </div>
        <nav aria-label="画中朝代">
          {chapters.map((entry, idx) => (
            <Link
              key={entry.id}
              href={entry.href}
              prefetch={false}
              data-poetry-turn=""
              data-active={activeEntry?.id === entry.id ? 'true' : undefined}
              onMouseEnter={() => warm(entry.href)}
              onFocus={() => warm(entry.href)}
              onClick={(event) => open(event, entry)}
              className={`${styles.label} ${entry.id === 'weijin' ? styles.longLabel : ''}`}
              style={
                {
                  '--x': `${entry.desktop[0]}%`,
                  '--y': `${entry.desktop[1]}%`,
                  '--phone-x': `${entry.phone[0]}%`,
                  '--phone-y': `${entry.phone[1]}%`,
                  '--order': idx,
                } as CSSProperties
              }
            >
              {entry.name}
            </Link>
          ))}
        </nav>
        <canvas ref={overlay} className={styles.effect} aria-hidden="true" />
        {activeEntry && (
          <div className={styles.unrollStatus} role="status" aria-live="polite">
            <span className={styles.unrollSeal} aria-hidden="true">
              卷
            </span>
            <span>正在展卷 · {activeEntry.name}</span>
            {ERA_MOTIF[activeEntry.id] && (
              <small className={styles.unrollMotif}>{ERA_MOTIF[activeEntry.id]}</small>
            )}
          </div>
        )}
      </div>
      <section className={styles.mobileIndex} aria-label="七朝总目速览">
        <div className={styles.mobileIndexHead}>
          <p className={styles.mobileIndexKicker}>诗境 · 历代诗人列传</p>
          <h2>择一朝代，展卷入画</h2>
        </div>
        <div className={styles.mobileEraGrid}>
          {chapters.map((entry) => (
            <Link
              key={`card-${entry.id}`}
              href={entry.href}
              prefetch={false}
              data-poetry-turn=""
              className={styles.mobileEraCard}
              onClick={(event) => open(event, entry)}
            >
              <strong>{entry.name}</strong>
              <span>{ERA_MOTIF[entry.id] || '展卷赏读历代名家'}</span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
