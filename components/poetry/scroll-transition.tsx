'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ShijingNavigation } from './shijing-navigation';
import './shijing-type.css';
import styles from './scroll-transition.module.css';

type TurnPage = (href: string, verse?: string) => void;
const TurnPageContext = createContext<TurnPage | null>(null);

export function usePoetryTurnPage(): TurnPage {
  const turn = useContext(TurnPageContext);
  const router = useRouter();
  return turn ?? ((href) => router.push(href));
}

const DEFAULT_VERSE = '行到水穷处，坐看云起时。';

export function PoetryPageTransition({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [windowStage, setWindowStage] = useState<'closed' | 'opening' | null>(null);
  const [verse, setVerse] = useState(DEFAULT_VERSE);
  const pending = useRef<{ from: string; started: number } | null>(null);
  const timers = useRef<number[]>([]);

  const reset = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    pending.current = null;
    setWindowStage(null);
  }, []);

  const turnPage = useCallback<TurnPage>(
    (href, poemLine) => {
      if (!href.startsWith('/') || href.startsWith('//') || pending.current?.from === pathname)
        return;
      if (pending.current) reset();
      if (
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        href.split(/[?#]/)[0] === pathname
      ) {
        router.push(href);
        return;
      }
      pending.current = { from: pathname, started: performance.now() };
      setVerse(poemLine || DEFAULT_VERSE);
      setWindowStage('closed');
      router.prefetch(href);
      timers.current.push(window.setTimeout(() => router.push(href), 210));
      timers.current.push(window.setTimeout(reset, 5000));
    },
    [pathname, reset, router],
  );

  useEffect(() => {
    const pageTurn = pending.current;
    if (!pageTurn || pageTurn.from === pathname) return;
    const wait = Math.max(0, 280 - (performance.now() - pageTurn.started));
    timers.current.push(
      window.setTimeout(() => {
        setWindowStage('opening');
        timers.current.push(window.setTimeout(reset, 385));
      }, wait),
    );
  }, [pathname, reset]);

  useEffect(() => {
    window.addEventListener('popstate', reset);
    return () => {
      window.removeEventListener('popstate', reset);
      timers.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, [reset]);

  return (
    <TurnPageContext.Provider value={turnPage}>
      <ShijingNavigation onNavigate={turnPage} />
      {children}
      {windowStage && (
        <div className={styles.overlay} data-stage={windowStage} role="status" aria-live="polite">
          <div className={styles.wall} aria-hidden="true" />
          <div className={styles.frame} aria-hidden="true">
            <div className={styles.inside}>
              <div className={`${styles.shutter} ${styles.left}`}>
                <span />
                <i />
              </div>
              <div className={`${styles.shutter} ${styles.right}`}>
                <span />
                <i />
              </div>
            </div>
          </div>
          <p className={styles.verse} lang="zh-CN">
            {verse}
          </p>
        </div>
      )}
    </TurnPageContext.Provider>
  );
}
