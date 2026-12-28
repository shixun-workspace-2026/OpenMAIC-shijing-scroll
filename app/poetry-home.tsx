'use client';

/**
 * 诗境根路由的页面组合层。
 *
 * 本组件只负责拼装首页区块，并在用户使用翻页导航前后保存和恢复滚动位置；
 * 实际的诗境发现、作品推荐和最近课堂逻辑分别由子组件负责。
 */
import { useCallback, useLayoutEffect } from 'react';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { ScrollDiscover } from '@/components/poetry/scroll-discover';
import { PoetryStudyEntry } from '@/components/poetry/poetry-study-entry';
import { ScrollHero } from '@/components/poetry/scroll-hero';
import { usePoetryTurnPage } from '@/components/poetry/scroll-transition';
import styles from './poetry-home.module.css';

const HOME_SCROLL_KEY = 'shijing:home-scroll-y';

export function PoetryHome() {
  const turnPage = usePoetryTurnPage();

  // 从诗境内部页面返回首页时恢复先前的阅读位置。
  // 如果目标地址带锚点，则保留锚点导航，不再主动覆盖浏览器的位置。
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
        // sessionStorage 是临时导航状态：刷新或返回时可恢复首页位置，
        // 不会把滚动位置写入课程或用户持久数据。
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
      <PoetryStudyEntry onNavigate={navigate} />
      <ScrollHero onNavigate={navigate} />
      <ScrollDiscover onNavigate={navigate} />
      <MotuanCompanion
        pageRole="home"
        defaultEdgeDocked
        defaultCorner="bottom-right"
        defaultDockTopRatio={0.44}
        defaultBottomOffset={92}
        hostSignal={{ scopeKey: 'poetry-home' }}
      />
    </main>
  );
}
