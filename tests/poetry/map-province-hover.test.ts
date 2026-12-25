import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProvinceHover, placeProvinceHint } from '@/lib/poetry/map-province-hover';

describe('province hover feedback', () => {
  afterEach(() => vi.useRealTimers());

  it('waits for a brief dwell, keeps the timer while crossing the same province, and fades on exit', () => {
    vi.useFakeTimers();
    const changes: (string | null)[] = [];
    const hover = createProvinceHover((name) => changes.push(name), 150);
    hover.move('江苏省');
    vi.advanceTimersByTime(100);
    hover.move('江苏省');
    vi.advanceTimersByTime(49);
    expect(changes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(changes).toEqual(['江苏省']);
    hover.clear();
    expect(changes).toEqual(['江苏省', null]);
  });

  it('cancels a short hover and clears the old province before showing another', () => {
    vi.useFakeTimers();
    const changes: (string | null)[] = [];
    const hover = createProvinceHover((name) => changes.push(name), 150);
    hover.move('浙江省');
    vi.advanceTimersByTime(80);
    hover.move('安徽省');
    vi.advanceTimersByTime(150);
    expect(changes).toEqual(['安徽省']);
    hover.move(null);
    expect(changes).toEqual(['安徽省', null]);
  });

  it('keeps the hint near the pointer while avoiding labels, markers, overlays and viewport edges', () => {
    const viewport = { width: 600, height: 400 };
    const obstacles = [
      { x1: 160, y1: 220, x2: 350, y2: 300 },
      { x1: 0, y1: 0, x2: 600, y2: 64 },
    ];
    const placed = placeProvinceHint(150, 210, 180, 48, viewport, obstacles);
    expect(placed).not.toBeNull();
    const [x, y] = placed!;
    expect(x).toBeGreaterThanOrEqual(8);
    expect(y).toBeGreaterThanOrEqual(64);
    const box = { x1: x - 4, y1: y - 4, x2: x + 184, y2: y + 52 };
    expect(
      obstacles.some(
        (item) => !(box.x2 < item.x1 || box.x1 > item.x2 || box.y2 < item.y1 || box.y1 > item.y2),
      ),
    ).toBe(false);
  });

  it('hides the hint if every nearby position is occupied', () => {
    expect(
      placeProvinceHint(100, 100, 180, 48, { width: 380, height: 300 }, [
        { x1: 0, y1: 0, x2: 380, y2: 300 },
      ]),
    ).toBeNull();
  });
});
