'use client';

import { Maximize, Minimize } from 'lucide-react';
import type { usePlaybackFullscreen } from '@/lib/hooks/use-playback-fullscreen';
import styles from './video-fullscreen-button.module.css';

export function VideoFullscreenButton({
  controller: { buttonRef, error, available, pending, fullscreen, toggle },
  label,
}: {
  controller: Omit<ReturnType<typeof usePlaybackFullscreen>, 'containerRef'>;
  label: string;
}) {
  return (
    <div className={styles.tools}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        disabled={!available || pending}
        aria-label={fullscreen ? '退出视频全屏' : `全屏观看${label}`}
        aria-pressed={fullscreen}
        aria-busy={pending}
        title={
          !available
            ? '当前浏览器不支持视频全屏'
            : fullscreen
              ? '退出视频全屏（Esc）'
              : `全屏观看${label}`
        }
        onClick={(event) => {
          event.stopPropagation();
          void toggle();
        }}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Spacebar') event.stopPropagation();
        }}
      >
        {fullscreen ? (
          <Minimize size={19} aria-hidden="true" />
        ) : (
          <Maximize size={19} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
