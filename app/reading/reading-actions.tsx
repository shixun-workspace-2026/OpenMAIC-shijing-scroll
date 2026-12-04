'use client';
import { useRef, useState } from 'react';
import styles from '@/components/poetry/shijing-pages.module.css';
export function ReadExcerpt({ slug }: { slug: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState('');
  return (
    <>
      <audio ref={audio} src={`/poetry/scroll/voice/${slug}.wav`} preload="none" />
      <button
        type="button"
        className={styles.chip}
        onClick={() => {
          if (!audio.current) return;
          audio.current.currentTime = 0;
          void audio.current
            .play()
            .then(() => setStatus('正在朗诵'))
            .catch(() => setStatus('无法播放，请再试一次。'));
        }}
      >
        听名句
      </button>
      <span className={styles.note} role="status">
        {' '}
        {status}
      </span>
    </>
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
