'use client';

import Image from 'next/image';
import { ArrowDown, Pause, Play } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { paintings } from './window-paintings';
import styles from './poetry-study-entry.module.css';

const selection = [
  { filename: 'fuchun.webp', position: 'center 54%' },
  { filename: 'summer-mountains.webp', position: 'center 53%' },
  { filename: 'qingming.webp', position: 'center 45%' },
  { filename: 'sparrows.webp', position: 'center 56%' },
  { filename: 'rain-clearing.webp', position: 'center 58%' },
];

const slides = selection.map(({ filename, position }) => {
  const painting = paintings.find(({ file }) => file.endsWith('/' + filename));
  if (!painting) throw new Error('Missing homepage painting: ' + filename);
  return { ...painting, position };
});

const rotationMs = 5000;

export function HomeArtCarousel({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  const [requested, setRequested] = useState<number[]>([0]);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(true);
  const [playback, setPlayback] = useState<boolean | null>(null);
  const playing = playback ?? !reduced;
  const painting = slides[shown];
  const select = (index: number) => {
    setRequested((list) => list.includes(index) ? list : [...list, index]);
    setActive(index);
  };
  useEffect(() => {
    const image = document.getElementById('shijing-slide-' + active) as HTMLImageElement | null;
    if (image?.complete && image.naturalWidth) setShown(active);
  }, [active]);
  const action = playing ? '暂停轮播' : '继续轮播';

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const followMotion = () => setReduced(preference.matches);
    const followVisibility = () => setVisible(!document.hidden);
    followMotion();
    followVisibility();
    preference.addEventListener('change', followMotion);
    document.addEventListener('visibilitychange', followVisibility);
    return () => {
      preference.removeEventListener('change', followMotion);
      document.removeEventListener('visibilitychange', followVisibility);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible || active !== shown) return;
    const timer = window.setTimeout(() => select((active + 1) % slides.length), rotationMs);
    return () => window.clearTimeout(timer);
  }, [active, shown, playing, visible]);

  return (
    <section className={styles.entry} id="study" aria-labelledby="home-seek-title">
      <div className={styles.paintings} aria-hidden="true">
        {slides.map(({ file, position }, index) => requested.includes(index) && (
          <Image
            key={file}
            id={'shijing-slide-' + index}
            src={file}
            alt=""
            fill
            unoptimized
            sizes="100vw"
            draggable={false}
            loading="eager"
            fetchPriority={index === 0 ? 'high' : 'low'}
            className={styles.painting}
            data-active={index === shown}
            onLoad={() => { if (index === active) setShown(index); }}
            onError={() => {
              if (index !== active) return;
              setPlayback(false);
              setActive(shown);
              setRequested((list) => index === shown ? list : list.filter((i) => i !== index));
            }}
            style={{ objectPosition: position }}
          />
        ))}
      </div>
      {children}
      <div className={styles.heroFooter}>
        <a
          className={styles.artCredit}
          href="/poetry/classical-gallery/credits.txt"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={painting.artist + ' ' + painting.title + '，查看图源和授权（新窗口）'}
          title={painting.artist + ' ' + painting.title}
        >
          {painting.artist} {painting.title}
        </a>
        <a href="#long-scroll" className={styles.scrollLink}>
          展开十人长卷 <ArrowDown size={15} aria-hidden="true" />
        </a>
        <div className={styles.controls} role="group" aria-label="古画轮播">
          {slides.map((slide, index) => (
            <button
              className={styles.dot}
              key={slide.file}
              type="button"
              aria-label={'切换到' + slide.title}
              title={slide.title}
              aria-current={index === shown ? 'true' : undefined}
              onClick={() => select(index)}
            />
          ))}
          <button
            className={styles.playback}
            type="button"
            onClick={() => setPlayback(!playing)}
            aria-label={action}
            title={action}
          >
            {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  );
}
