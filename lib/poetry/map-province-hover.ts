import { boxesOverlap, type ScreenBox } from './map-label-layout';

/** Repeated moves within a province keep the original dwell deadline. */
export function createProvinceHover(onChange: (name: string | null) => void, delay = 150) {
  let candidate: string | null = null;
  let visible: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const clear = () => {
    cancelTimer();
    candidate = null;
    if (visible !== null) onChange(null);
    visible = null;
  };
  return {
    move(name: string | null) {
      if (candidate === name) return;
      clear();
      candidate = name;
      if (name)
        timer = setTimeout(() => {
          timer = undefined;
          visible = name;
          onChange(name);
        }, delay);
    },
    clear,
    dispose: clear,
  };
}

/** A hint yields to geographic labels instead of moving those labels. */
export function placeProvinceHint(
  x: number,
  y: number,
  width: number,
  height: number,
  viewport: { width: number; height: number },
  obstacles: readonly ScreenBox[],
): [number, number] | null {
  const gap = 16;
  const margin = 8;
  const candidates = [
    [x + gap, y + gap],
    [x + gap, y - height - gap],
    [x - width - gap, y + gap],
    [x - width - gap, y - height - gap],
  ];
  for (const [left, top] of candidates) {
    if (
      left < margin ||
      top < margin ||
      left + width > viewport.width - margin ||
      top + height > viewport.height - margin
    )
      continue;
    const box = { x1: left - 4, y1: top - 4, x2: left + width + 4, y2: top + height + 4 };
    if (!obstacles.some((other) => boxesOverlap(box, other))) return [left, top];
  }
  return null;
}
