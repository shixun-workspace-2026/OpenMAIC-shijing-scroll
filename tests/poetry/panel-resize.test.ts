import { expect, it } from 'vitest';
import { resizePanelBox } from '@/lib/poetry/panel-resize';
const bounds = { left: 0, top: 100, right: 1200, bottom: 800 };
const box = { left: 800, top: 120, width: 400, height: 600 };
it('grows a right dock from its left edge without moving the opposite edge', () => {
  expect(resizePanelBox(box, 'w', -180, 0, bounds, 320, 220)).toEqual({ ...box, left: 620, width: 580 });
});
it('resizes both axes and respects the available stage and minimum dimensions', () => {
  expect(resizePanelBox(box, 'nw', -2000, -2000, bounds, 320, 220)).toEqual({ left: 0, top: 100, width: 1200, height: 620 });
  expect(resizePanelBox(box, 'nw', 2000, 2000, bounds, 320, 220)).toEqual({ left: 880, top: 500, width: 320, height: 220 });
});
it('grows a left poem scroll from its right edge', () => {
  expect(resizePanelBox({ left: 0, top: 120, width: 228, height: 400 }, 'se', 200, 100, bounds, 228, 220)).toEqual({ left: 0, top: 120, width: 428, height: 500 });
});
it('keeps panes reachable when the viewport becomes smaller than their minimum size', () => {
  expect(resizePanelBox(box, 'se', 0, 0, { left: 0, top: 0, right: 260, bottom: 180 }, 320, 220)).toEqual({ left: 0, top: 0, width: 260, height: 180 });
});
