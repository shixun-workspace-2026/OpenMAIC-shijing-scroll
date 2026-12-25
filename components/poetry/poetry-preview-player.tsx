'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { LoaderCircle, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useShijingBgmDuck } from './shijing-bgm-provider';
import styles from './poetry-preview-player.module.css';

type PreviewVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

export function PoetryPreviewPlayer({ src, poster, label }: {
  src: string;
  poster: string;
  label: string;
}) {
  const playerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<PreviewVideo>(null);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchRevealOnly = useRef(false);
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState('');

  useShijingBgmDuck(`poetry-preview:${id}`, playing && !muted);

  useEffect(() => {
    setFullscreenAvailable(Boolean(playerRef.current?.requestFullscreen || videoRef.current?.webkitEnterFullscreen));
    const sync = () => setFullscreen(document.fullscreenElement === playerRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
    };
  }, []);

  const revealControls = () => {
    setControlsVisible(true);
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => setControlsVisible(false), 2200);
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (touchRevealOnly.current) {
      touchRevealOnly.current = false;
      revealControls();
      return;
    }
    revealControls();
    if (!video.paused && !video.ended) {
      video.pause();
      return;
    }
    setError('');
    setLoading(true);
    if (video.error) video.load();
    if (video.ended || ended) video.currentTime = 0;
    try {
      await video.play();
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError('暂时无法播放，请点击重试。');
      setPlaying(false);
    } finally {
      setLoading(false);
    }
  };

  const toggleFullscreen = async () => {
    revealControls();
    try {
      if (document.fullscreenElement === playerRef.current) await document.exitFullscreen();
      else if (playerRef.current?.requestFullscreen) await playerRef.current.requestFullscreen();
      else videoRef.current?.webkitEnterFullscreen?.();
    } catch {
      setError('暂时无法进入全屏，请稍后重试。');
    }
  };

  const action = loading ? '正在加载' : error ? '重试播放' : ended ? '重播意境' : playing ? '暂停意境' : started ? '继续播放' : '播放意境';
  const Icon = loading ? LoaderCircle : ended ? RotateCcw : playing ? Pause : Play;

  return (
    <div ref={playerRef} className={styles.player} data-playing={playing} data-controls-visible={controlsVisible}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') revealControls(); }}
      onPointerMove={revealControls} onPointerLeave={() => setControlsVisible(false)}>
      <video ref={videoRef} playsInline preload="none" poster={poster} aria-label={label}
        onPlay={() => { setStarted(true); setEnded(false); setPlaying(true); }}
        onPlaying={() => { setLoading(false); setControlsVisible(false); }}
        onWaiting={() => { if (videoRef.current && !videoRef.current.paused) setLoading(true); }}
        onPause={() => { setPlaying(false); setLoading(false); }}
        onEnded={() => { setPlaying(false); setEnded(true); setLoading(false); }}
        onVolumeChange={() => setMuted(Boolean(videoRef.current?.muted || videoRef.current?.volume === 0))}
        onError={() => { setPlaying(false); setLoading(false); setError('暂时无法播放，请点击重试。'); }}>
        <source src={src} type="video/mp4" />
      </video>
      <button type="button" className={styles.toggle} aria-label={action} aria-busy={loading}
        data-loading={loading}
        onPointerDown={(event) => { touchRevealOnly.current = event.pointerType === 'touch' && !controlsVisible; }}
        onClick={() => void togglePlayback()}>
        <span className={styles.center}>
          <span className={styles.disc}><Icon aria-hidden="true" className={loading ? styles.spin : undefined} /></span>
        </span>
      </button>
      <div className={styles.tools} role="group" aria-label="视频设置">
        <button type="button" className={styles.tool} aria-label={muted ? '开启视频声音' : '关闭视频声音'}
          aria-pressed={muted} title={muted ? '开启视频声音' : '关闭视频声音'} onClick={() => {
            if (videoRef.current) {
              videoRef.current.muted = !muted;
              if (muted && videoRef.current.volume === 0) videoRef.current.volume = 1;
              setMuted(videoRef.current.muted);
            }
            revealControls();
          }}>
          {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
        </button>
        {fullscreenAvailable && <button type="button" className={styles.tool}
          aria-label={fullscreen ? '退出视频全屏' : '全屏观看视频'} title={fullscreen ? '退出全屏' : '全屏观看'}
          onClick={() => void toggleFullscreen()}>
          {fullscreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
        </button>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
