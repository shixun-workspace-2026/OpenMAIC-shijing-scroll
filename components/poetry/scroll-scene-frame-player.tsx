'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './scroll-hero.module.css';

export interface SceneFrameSheet {
  x: number;
  y: number;
  width: number;
  height: number;
  columns: number;
  delay: readonly number[];
}

interface SceneFramePlayerProps {
  src: string;
  sheet: SceneFrameSheet;
  sceneWidth: number;
  sceneHeight: number;
  onReady: (ready: boolean) => void;
}

export function SceneFramePlayer({
  src,
  sheet,
  sceneWidth,
  sceneHeight,
  onReady,
}: SceneFramePlayerProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const width = sheet.width * 2;
  const height = sheet.height * 2;

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !context) return;

    const atlas = new window.Image();
    const stops: number[] = [];
    let duration = 0;
    for (const delay of sheet.delay) {
      duration += delay;
      stops.push(duration);
    }

    let disposed = false;
    let timer = 0;
    let painted = -1;
    context.globalCompositeOperation = 'copy';
    context.imageSmoothingEnabled = false;

    const draw = (frame: number) => {
      if (painted === frame) return;
      const x = (frame % sheet.columns) * width;
      const y = Math.floor(frame / sheet.columns) * height;
      context.drawImage(atlas, x, y, width, height, 0, 0, width, height);
      painted = frame;
    };

    atlas.src = src;
    void atlas
      .decode()
      .then(() => {
        const rows = Math.ceil(stops.length / sheet.columns);
        if (
          disposed ||
          atlas.naturalWidth !== width * sheet.columns ||
          atlas.naturalHeight !== height * rows
        )
          return;

        const started = performance.now();
        const play = () => {
          const elapsed = (performance.now() - started) % duration;
          const frame = stops.findIndex((end) => elapsed < end);
          draw(frame);
          timer = window.setTimeout(play, Math.max(1, stops[frame] - elapsed));
        };
        play();
        setReady(true);
        onReady(true);
      })
      .catch(() => {
        if (!disposed) onReady(false);
      });

    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [height, onReady, sheet, src, width]);

  return (
    <canvas
      ref={ref}
      className={styles.sceneImage}
      width={width}
      height={height}
      style={{
        inset: 'auto',
        left: `${(100 * sheet.x) / sceneWidth}%`,
        top: `${(100 * sheet.y) / sceneHeight}%`,
        width: `${(100 * sheet.width) / sceneWidth}%`,
        height: `${(100 * sheet.height) / sceneHeight}%`,
        visibility: ready ? 'visible' : 'hidden',
      }}
      aria-hidden="true"
    />
  );
}
