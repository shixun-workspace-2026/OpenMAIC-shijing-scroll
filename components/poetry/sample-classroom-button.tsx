'use client';

import { BookOpen, LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { usePoetryTurnPage } from './scroll-transition';
import styles from './poetry-study-entry.module.css';

export function SampleClassroomButton({
  label = '先读《枫桥夜泊》',
  onNavigate,
  className,
}: {
  label?: string;
  className?: string;
  onNavigate?: (href: string, verse?: string) => void;
}) {
  const turnPage = usePoetryTurnPage();
  const active = useRef(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  const open = async () => {
    if (active.current) return;
    active.current = true;
    setOpening(true);
    setError('');
    try {
      const response = await fetch('/api/poetry/sample-classroom', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      });
      const data = await response.json();
      if (!response.ok || typeof data.id !== 'string') {
        throw new Error(typeof data.error === 'string' ? data.error : '暂时无法打开样课。');
      }
      (onNavigate ?? turnPage)(`/classroom/${encodeURIComponent(data.id)}`, '夜半钟声到客船。');
    } catch (cause) {
      setError(cause instanceof Error && cause.message !== 'Failed to fetch'
        ? cause.message : '样课连接中断，请重试。');
      active.current = false;
      setOpening(false);
    }
  };

  return (
    <div className={styles.sample}>
      <button type="button" className={className ?? styles.sampleButton} onClick={() => void open()} disabled={opening} aria-busy={opening}>
        {opening ? <LoaderCircle size={17} className={styles.spinner} aria-hidden="true" /> : <BookOpen size={17} aria-hidden="true" />}
        {opening ? '正在打开样课…' : label}
      </button>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
