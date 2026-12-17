'use client';
import { useRef, useState } from 'react';
import styles from '@/components/poetry/shijing-pages.module.css';
import { useShijingBgm, useShijingBgmDuck } from '@/components/poetry/shijing-bgm-provider';
import { localRecitationSource, recitationReferences } from '@/lib/poetry/scroll-audio';

export function ReadExcerpt({ slug }: { slug: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const request = useRef(0);
  const [status, setStatus] = useState('');
  const [playbackState, setPlaybackState] = useState<'idle' | 'loading' | 'playing' | 'paused'>(
    'idle',
  );
  const reference = recitationReferences[slug];
  const { setEnabled: setGlobalMusicEnabled } = useShijingBgm();
  useShijingBgmDuck('reading-recitation', playbackState === 'playing');

  const playExcerpt = () => {
    const player = audio.current;
    if (!player) return;
    const playback = ++request.current;
    if (playbackState === 'playing') {
      player.pause();
      setPlaybackState('paused');
      setStatus('已暂停朗读');
      return;
    }
    if (playbackState === 'idle') player.currentTime = 0;
    setPlaybackState('loading');
    setStatus('正在加载朗读…');
    void player.play().then(
      () => {
        if (request.current !== playback) return;
        setPlaybackState('playing');
        setStatus('正在朗读本地短句');
      },
      () => {
        if (request.current !== playback) return;
        setPlaybackState('idle');
        setStatus('短句暂时无法播放，请重试。');
      },
    );
  };

  return (
    <div className={styles.actions}>
      <audio
        ref={audio}
        src={localRecitationSource(slug)}
        preload="none"
        onEnded={() => {
          setPlaybackState('idle');
          setStatus('朗读结束');
        }}
      />
      {reference && (
        <a
          className={styles.chip}
          href={reference.url}
          target="_blank"
          rel="noreferrer"
          onClick={() => {
            request.current += 1;
            audio.current?.pause();
            setPlaybackState('idle');
            setStatus('');
            setGlobalMusicEnabled(false);
          }}
        >
          听{reference.reader}
          {reference.format ?? '朗诵'} ↗
        </a>
      )}
      <button
        type="button"
        className={styles.chip}
        onClick={playExcerpt}
        disabled={playbackState === 'loading'}
      >
        {playbackState === 'playing'
          ? '暂停朗读'
          : playbackState === 'paused'
            ? '继续朗读'
            : '听本地短句'}
      </button>
      <span className={styles.note} role="status">
        {status}
      </span>
    </div>
  );
}
export function FindTheDuck() {
  const [choice, setChoice] = useState<string>();
  return (
    <section className={styles.panel}>
      <h2>寻画 · 找到孤鹜</h2>
      <p className={styles.note}>读「落霞与孤鹜齐飞」，再点图中一个位置。</p>
      <div className={styles.playfield}>
        <img
          src="/poetry/scroll/panel-04.webp"
          alt="落霞下的滕王阁，飞鸟掠过水面，远处江上有一轮明月。"
        />
        {[
          ['阁楼', '18%', '24%'],
          ['飞鸟', '46%', '20%'],
          ['明月', '83%', '14%'],
        ].map(([id, left, top], i) => (
          <button
            type="button"
            aria-label={id}
            key={id}
            className={styles.hotspot}
            style={{ left, top }}
            onClick={() => setChoice(id)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <p role="status">
        {choice === '飞鸟'
          ? '找到了。孤鹜是落霞前飞过的一只野鸭，给开阔的水天添了一笔动势。'
          : choice
            ? '再找找，留意落霞前掠过的小小剪影。'
            : ' '}
      </p>
    </section>
  );
}
