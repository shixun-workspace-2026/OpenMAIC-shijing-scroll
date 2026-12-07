'use client';

import { useCallback, useLayoutEffect } from 'react';
import { ScrollDiscover } from '@/components/poetry/scroll-discover';
import { ScrollHero } from '@/components/poetry/scroll-hero';
import { usePoetryTurnPage } from '@/components/poetry/scroll-transition';
import { ShijingClassroomHome } from '@/components/poetry/shijing-classroom-home';
import styles from './poetry-home.module.css';

const HOME_SCROLL_KEY = 'shijing:home-scroll-y';

export function PoetryHome() {
  const turnPage = usePoetryTurnPage();

  useLayoutEffect(() => {
    try {
      const savedY = sessionStorage.getItem(HOME_SCROLL_KEY);
      if (savedY) {
        sessionStorage.removeItem(HOME_SCROLL_KEY);
        if (!location.hash) {
          const frame = window.requestAnimationFrame(() =>
            window.scrollTo({ top: Number(savedY), behavior: 'instant' }),
          );
          return () => window.cancelAnimationFrame(frame);
        }
      }
    } catch {
      // The home page works without session storage.
    }
  }, []);

  const navigate = useCallback(
    (href: string, verse?: string) => {
      try {
        sessionStorage.setItem(HOME_SCROLL_KEY, String(window.scrollY));
      } catch {
        // A private browser can disable session storage.
      }
      turnPage(href, verse);
    },
    [turnPage],
  );

  return (
    <main className={styles.page} lang="zh-CN">
      <ScrollHero onNavigate={navigate} />
      <ScrollDiscover onNavigate={navigate} />
      <ShijingClassroomHome />
    </main>
  );
}
