'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PaperWindow } from '@/components/poetry/paper-window';
import styles from './preview.module.css';

export default function PaperWindowPreview() {
  const [take, replay] = useState(0);
  const [paused, setPaused] = useState(false);
  return (
    <main className={styles.stage} lang="zh-CN">
      <h1>诗境 · 纸窗</h1>
      <PaperWindow key={take} preview paused={paused} />
      <div className={styles.actions}>
        <button type="button" onClick={() => setPaused(!paused)}>{paused ? '继续' : '暂停'}</button>
        <button type="button" onClick={() => { replay(take + 1); setPaused(false); }}>重播</button>
        <a href="/poetry/classical-gallery/credits.txt" target="_blank" rel="noreferrer">画作出处</a>
        <Link href="/">返回寻诗</Link>
      </div>
    </main>
  );
}

