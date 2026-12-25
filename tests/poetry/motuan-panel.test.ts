import { expect, it } from 'vitest';
import { resizeMotuanPanel, type PanelResizeEdge } from '@/lib/poetry/motuan-panel';

const start = { left: 300, top: 220, width: 336, height: 380 };
const viewport = { width: 1280, height: 900 };

it.each<{ edge: PanelResizeEdge; expected: typeof start }>([
  { edge: 'left', expected: { left: 260, top: 220, width: 376, height: 380 } },
  { edge: 'right', expected: { left: 300, top: 220, width: 296, height: 380 } },
  { edge: 'top', expected: { left: 300, top: 190, width: 336, height: 410 } },
  { edge: 'bottom', expected: { left: 300, top: 220, width: 336, height: 350 } },
  { edge: 'nw', expected: { left: 260, top: 190, width: 376, height: 410 } },
  { edge: 'ne', expected: { left: 300, top: 190, width: 296, height: 410 } },
  { edge: 'sw', expected: { left: 260, top: 220, width: 376, height: 350 } },
  { edge: 'se', expected: { left: 300, top: 220, width: 296, height: 350 } },
])('resizes $edge without moving the opposite edges', ({ edge, expected }) => {
  expect(resizeMotuanPanel(start, edge, -40, -30, viewport)).toEqual(expected);
});

it('expands to viewport edges without an arbitrary maximum size', () => {
  const upperLeft = resizeMotuanPanel(start, 'nw', -5000, -5000, viewport);
  const full = resizeMotuanPanel(upperLeft, 'se', 5000, 5000, viewport);
  expect(full).toEqual({ left: 12, top: 12, width: 1256, height: 876 });
});

it('keeps a usable minimum size when an edge is dragged past the opposite edge', () => {
  expect(resizeMotuanPanel(start, 'nw', 5000, 5000, viewport)).toEqual({
    left: 356,
    top: 320,
    width: 280,
    height: 280,
  });
});

it('fits narrow screens even when they are smaller than the usual minimum', () => {
  const tiny = { width: 260, height: 250 };
  const fitted = { left: 12, top: 12, width: 236, height: 226 };
  expect(resizeMotuanPanel(fitted, 'se', -500, -500, tiny)).toEqual(fitted);
});
