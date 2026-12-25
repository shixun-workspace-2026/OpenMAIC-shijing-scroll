export interface ScreenBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

/** Geographic labels stay at their projected anchor; lower-priority labels yield on overlap. */
export function placeAnchoredMapLabel(
  x: number,
  y: number,
  width: number,
  height: number,
  placed: ScreenBox[],
  options: { keepVisible?: boolean; alignment?: 'above' | 'city-dot' } = {},
): [number, number] | null {
  // City dots sit 6px from the button's left edge (4px padding + half the 4px dot).
  const left = options.alignment === 'city-dot' ? x - 6 : x - width / 2;
  const top = options.alignment === 'city-dot' ? y - height / 2 : y - height;
  const box = { x1: left - 6, y1: top - 4, x2: left + width + 6, y2: top + height + 4 };
  if (!options.keepVisible && placed.some((other) => boxesOverlap(box, other))) return null;
  placed.push(box);
  return [x, y];
}
