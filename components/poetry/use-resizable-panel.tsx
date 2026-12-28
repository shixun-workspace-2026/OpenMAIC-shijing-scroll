'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PANEL_EDGES, resizePanelBox, type PanelBox, type PanelEdge } from '@/lib/poetry/panel-resize';
import styles from './resizable-panel.module.css';

export function useResizablePanel(label: string, open: boolean, minWidth = 280) {
  const anchorRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<CSSProperties>();
  const boxRef = useRef<PanelBox | null>(null);
  const drag = useRef<{ id: number; edge: PanelEdge; x: number; y: number; box: PanelBox } | null>(null);
  const frame = () => {
    const anchor = anchorRef.current!;
    const fixed = getComputedStyle(anchor).position === 'fixed';
    const parent = fixed ? null : anchor.offsetParent as HTMLElement | null;
    const rect = parent?.getBoundingClientRect();
    const x = rect ? rect.left + parent!.clientLeft - parent!.scrollLeft : 0;
    const y = rect ? rect.top + parent!.clientTop - parent!.scrollTop : 0;
    return { x, y, bounds: {
      left: Math.max(0, rect?.left ?? 0), top: Math.max(0, rect?.top ?? 0),
      right: Math.min(window.innerWidth, rect?.right ?? window.innerWidth),
      bottom: Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight),
    } };
  };
  const apply = (box: PanelBox, edge: PanelEdge, dx: number, dy: number) => {
    const { x, y, bounds } = frame();
    if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
    const next = resizePanelBox(box, edge, dx, dy, bounds, minWidth, 220);
    boxRef.current = next;
    setLayout({ left: next.left - x, top: next.top - y, right: 'auto', bottom: 'auto', width: next.width, height: next.height });
  };
  // Keep resized panes reachable when switching window/fullscreen sizes.
  useEffect(() => {
    if (!open) return;
    const keepVisible = () => {
      const current = boxRef.current;
      if (!current || !anchorRef.current) return;
      const anchor = anchorRef.current;
      const fixed = getComputedStyle(anchor).position === 'fixed';
      const parent = fixed ? null : anchor.offsetParent as HTMLElement | null;
      const rect = parent?.getBoundingClientRect();
      const bounds = { left: Math.max(0, rect?.left ?? 0), top: Math.max(0, rect?.top ?? 0), right: Math.min(window.innerWidth, rect?.right ?? window.innerWidth), bottom: Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight) };
      if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
      const next = resizePanelBox(current, 'se', 0, 0, bounds, minWidth, 220);
      boxRef.current = next;
      setLayout({ left: next.left - (rect ? rect.left + parent!.clientLeft - parent!.scrollLeft : 0), top: next.top - (rect ? rect.top + parent!.clientTop - parent!.scrollTop : 0), right: 'auto', bottom: 'auto', width: next.width, height: next.height });
    };
    keepVisible();
    window.addEventListener('resize', keepVisible);
    return () => window.removeEventListener('resize', keepVisible);
  }, [open, minWidth]);
  const handles = open ? PANEL_EDGES.map(edge => (
    <button key={edge} type="button" className={styles.handle} data-edge={edge}
      aria-label={`调整${label}大小（${edge}）`} tabIndex={edge === 'se' ? 0 : -1}
      title="拖动边缘调整大小"
      onPointerDown={event => {
        if (event.button !== 0 || !panelRef.current) return;
        event.preventDefault(); event.stopPropagation();
        drag.current = { id: event.pointerId, edge, x: event.clientX, y: event.clientY, box: panelRef.current.getBoundingClientRect() };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.id === event.pointerId) apply(start.box, start.edge, event.clientX - start.x, event.clientY - start.y);
      }}
      onPointerUp={event => { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
      onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const offset = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
        if (!offset || !panelRef.current) return;
        event.preventDefault(); apply(panelRef.current.getBoundingClientRect(), 'se', offset[0], offset[1]);
      }} />
  )) : null;
  return { anchorRef, panelRef, layout, handles, panelStyle: layout ? { width: '100%', height: '100%', maxHeight: '100%', minHeight: 0 } as CSSProperties : undefined };
}
