export type PanelBox = { left: number; top: number; width: number; height: number };
export type PanelBounds = { left: number; top: number; right: number; bottom: number };
export const PANEL_EDGES = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'] as const;
export type PanelEdge = (typeof PANEL_EDGES)[number];

export function resizePanelBox(box: PanelBox, edge: PanelEdge, dx: number, dy: number, bounds: PanelBounds, minWidth: number, minHeight: number): PanelBox {
  const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
  const w = Math.min(minWidth, bounds.right - bounds.left);
  const h = Math.min(minHeight, bounds.bottom - bounds.top);
  let left = clamp(box.left, bounds.left, bounds.right - w);
  let top = clamp(box.top, bounds.top, bounds.bottom - h);
  let right = clamp(box.left + box.width, left + w, bounds.right);
  let bottom = clamp(box.top + box.height, top + h, bounds.bottom);
  if (edge.includes('w')) left = clamp(box.left + dx, bounds.left, right - w);
  if (edge.includes('e')) right = clamp(box.left + box.width + dx, left + w, bounds.right);
  if (edge.includes('n')) top = clamp(box.top + dy, bounds.top, bottom - h);
  if (edge.includes('s')) bottom = clamp(box.top + box.height + dy, top + h, bounds.bottom);
  return { left, top, width: right - left, height: bottom - top };
}
