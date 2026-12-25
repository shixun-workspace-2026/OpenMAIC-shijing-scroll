'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Fullscreen the mounted playback surface, without changing its playback mode. */
export function usePlaybackFullscreen() {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [available, setAvailable] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setAvailable(
      Boolean(containerRef.current?.requestFullscreen && document.fullscreenEnabled !== false),
    );
    let wasFullscreen = false;
    const sync = () => {
      const active = document.fullscreenElement === containerRef.current;
      setFullscreen(active);
      if (wasFullscreen && !active) buttonRef.current?.focus({ preventScroll: true });
      wasFullscreen = active;
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const toggle = useCallback(async () => {
    const container = containerRef.current;
    if (!container || busyRef.current) return;
    busyRef.current = true;
    setPending(true);
    setError('');
    try {
      if (document.fullscreenElement === container) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      } else {
        setError('当前浏览器暂不支持播放器全屏，可使用浏览器的全屏功能。');
      }
    } catch (cause) {
      console.warn('[Video fullscreen] Browser rejected the request:', cause);
      setError('全屏切换失败，请再次点击全屏按钮。');
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  }, []);

  return { containerRef, buttonRef, fullscreen, available, pending, error, toggle };
}
