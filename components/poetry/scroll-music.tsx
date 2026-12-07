'use client';

import { Music2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { scrollMusic } from '@/lib/poetry/scroll-audio';
import styles from './scroll-hero.module.css';

export function ScrollMusic({ reciting }: { reciting: boolean }) {
  const playerRef = useRef<HTMLAudioElement>(null);
  const playback = useRef(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(24);
  const [status, setStatus] = useState('');
  const track = scrollMusic[index];

  useEffect(() => {
    const player = playerRef.current;
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      playback.current += 1;
      player?.pause();
      setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      playback.current += 1;
      player?.pause();
    };
  }, []);

  const play = (nextIndex: number) => {
    const player = playerRef.current;
    if (!player) return;
    const attempt = ++playback.current;
    const src = scrollMusic[nextIndex].src;
    if (player.getAttribute('src') !== src) player.src = src;
    player.volume = volume / 100;
    setStatus('');
    void player.play().then(
      () => {
        if (playback.current === attempt) setPlaying(true);
      },
      () => {
        if (playback.current !== attempt) return;
        setPlaying(false);
        setStatus('配乐未能播放，请重试。');
      },
    );
  };

  return (
    <details className={styles.musicMenu}>
      <summary aria-label="配乐" data-playing={playing || undefined}>
        <Music2 aria-hidden="true" size={16} />
        配乐
      </summary>
      <div className={styles.musicPanel}>
        <label>
          曲目
          <select
            value={index}
            onChange={(event) => {
              const next = Number(event.currentTarget.value);
              setIndex(next);
              if (playing) play(next);
            }}
          >
            {scrollMusic.map((entry, optionIndex) => (
              <option key={entry.src} value={optionIndex}>
                {entry.title} · {entry.instrument}
              </option>
            ))}
          </select>
        </label>
        <label>
          音量
          <input
            type="range"
            min="0"
            max="100"
            value={volume}
            onChange={(event) => {
              const next = Number(event.currentTarget.value);
              setVolume(next);
              if (playerRef.current) playerRef.current.volume = next / 100;
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            if (playing) {
              playback.current += 1;
              playerRef.current?.pause();
              setPlaying(false);
            } else play(index);
          }}
        >
          {playing ? '暂停配乐' : '播放配乐'}
        </button>
        <p className={styles.audioCredit}>
          {track.artist} ·{' '}
          <a href={track.source} target="_blank" rel="noreferrer">
            原始录音
          </a>{' '}
          ·{' '}
          <a href={track.licenseUrl} target="_blank" rel="noreferrer">
            {track.license}
          </a>
        </p>
        {status && <p role="status">{status}</p>}
      </div>
      <audio
        ref={playerRef}
        muted={reciting}
        loop
        preload="none"
        data-poetry-audio="music"
        hidden
      />
    </details>
  );
}
