'use client';

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ScrollDiscover } from '@/components/poetry/scroll-discover';
import { ScrollHero } from '@/components/poetry/scroll-hero';
import { usePoetryTurnPage } from '@/components/poetry/scroll-transition';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { listStages, type StageListItem } from '@/lib/utils/stage-storage';
import styles from './poetry-home.module.css';

const HOME_SCROLL_KEY = 'shijing:home-scroll-y';

export function PoetryHome() {
  const gateOpen = useAccessCodeGateOpen();
  const authMode = useShijingAuth((state) => state.mode);
  const authUser = useShijingAuth((state) => state.user);
  const authVersion = useShijingAuth((state) => state.authVersion);
  const [recent, setRecent] = useState<{ ownerVersion: number; items: StageListItem[] }>();
  const turnPage = usePoetryTurnPage();

  useEffect(() => {
    if (!gateOpen) return;
    let active = true;
    void listStages()
      .then((stages) => {
        if (active) setRecent({ ownerVersion: authVersion, items: stages.slice(0, 8) });
      })
      .catch(() => {
        // The root layout reports storage failures.
      });
    return () => {
      active = false;
    };
  }, [gateOpen, authVersion]);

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
      <ScrollDiscover
        onNavigate={navigate}
        authMode={authMode}
        authUserName={authUser?.displayName}
        recent={recent?.ownerVersion === authVersion ? recent.items : []}
      />
    </main>
  );
}
