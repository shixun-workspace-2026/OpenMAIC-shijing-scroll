'use client';

import { useContext } from 'react';
import { WindowCover } from '@/components/poetry/paper-window';
import styles from './gallery.module.css';

export default function PoetGalleryLoading() {
  const covered = useContext(WindowCover);
  if (covered) {
    return (
      <div data-paper-boundary="" hidden={covered === 'covered'} className={styles.loadingStage}>
        <p role="status">正在展卷 · 朝代诗人卷…</p>
      </div>
    );
  }

  return (
    <main className={`${styles.shell} ${styles.loadingStage}`} lang="zh-CN">
      <div className={styles.loadingCard} role="status" aria-live="polite">
        <div className={styles.loadingMedallion} aria-hidden="true">
          <span className={styles.loadingRing} />
          <span className={styles.loadingRingOuter} />
          <span className={styles.loadingGlyph}>卷</span>
        </div>
        <p className={styles.loadingTitle}>正在展卷 · 诗人列传</p>
        <div className={styles.loadingRule} aria-hidden="true">
          <span />
        </div>
        <p className={styles.loadingNote}>墨韵初开，铺陈朝代人物与馆藏名录…</p>
      </div>
    </main>
  );
}
