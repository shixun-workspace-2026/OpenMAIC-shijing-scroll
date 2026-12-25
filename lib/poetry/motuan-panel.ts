export type PanelResizeEdge = 'top' | 'bottom' | 'left' | 'right' | 'nw' | 'ne' | 'sw' | 'se';
export interface MotuanPanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Move the grabbed edges while keeping the opposite edges stationary. */
export function resizeMotuanPanel(
  start: MotuanPanelRect,
  edge: PanelResizeEdge,
  dx: number,
  dy: number,
  viewport: { width: number; height: number },
): MotuanPanelRect {
  const margin = 12;
  const minWidth = Math.min(280, Math.max(0, viewport.width - margin * 2));
  const minHeight = Math.min(280, Math.max(0, viewport.height - margin * 2));
  let { left, top } = start;
  let right = left + start.width;
  let bottom = top + start.height;
  if (['left', 'nw', 'sw'].includes(edge))
    left = Math.max(margin, Math.min(right - minWidth, left + dx));
  if (['right', 'ne', 'se'].includes(edge))
    right = Math.min(viewport.width - margin, Math.max(left + minWidth, right + dx));
  if (['top', 'nw', 'ne'].includes(edge))
    top = Math.max(margin, Math.min(bottom - minHeight, top + dy));
  if (['bottom', 'sw', 'se'].includes(edge))
    bottom = Math.min(viewport.height - margin, Math.max(top + minHeight, bottom + dy));
  return { left, top, width: right - left, height: bottom - top };
}
