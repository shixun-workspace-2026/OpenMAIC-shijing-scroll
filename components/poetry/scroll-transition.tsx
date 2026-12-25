'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { advancePaperWindow, PaperWindow, WindowCover } from './paper-window';
import { ShijingNavigation } from './shijing-navigation';
import { ShijingFooter } from './shijing-footer';
import './shijing-type.css';
import styles from './scroll-transition.module.css';

type TurnPage = (href: string, verse?: string) => void;
type Turn = {
  id: number;
  from: string;
  finished: boolean;
  controlled: boolean;
  dismissed?: boolean;
};
const TurnPageContext = createContext<TurnPage | null>(null);
const motion = '(prefers-reduced-motion: reduce)';
const publicRoute = /^\/(?:$|(?:poems|poets|reading|plaza|classrooms|map|feihualing|mine)(?:\/|$))/;

export function usePoetryTurnPage(): TurnPage {
  const turn = useContext(TurnPageContext);
  const router = useRouter();
  return turn ?? ((href) => router.push(href));
}

export function PoetryPageTransition({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [navigating, startNavigation] = useTransition();
  const [turn, setTurn] = useState<Turn | null>(null);
  const serial = useRef(0);

  const begin = useCallback((target: string, controlled = false) => {
    const from = window.location.pathname;
    if (
      from === target ||
      !publicRoute.test(from) ||
      (!publicRoute.test(target) && !target.startsWith('/classroom/'))
    )
      return;
    advancePaperWindow();
    setTurn({
      from,
      controlled,
      id: ++serial.current,
      finished: window.matchMedia(motion).matches,
    });
  }, []);

  const turnPage = useCallback<TurnPage>(
    (href) => {
      if (!href.startsWith('/') || href.startsWith('//') || href.includes('\\')) return;
      begin(new URL(href, location.origin).pathname, true);
      startNavigation(() => router.push(href));
    },
    [begin, router],
  );

  useEffect(() => {
    // Observe plain Next links after React handles the click. Do not replace or
    // repeat Next's navigation, intercept form actions, or watch private tools.
    function onLink(event: MouseEvent) {
      if (
        event.button ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !(event.target instanceof Element)
      )
        return;
      const link = event.target.closest<HTMLAnchorElement>('main a[href]');
      if (
        location.pathname === '/' ||
        !link ||
        !event.defaultPrevented ||
        link.hasAttribute('data-poetry-turn') ||
        link.hasAttribute('download') ||
        link.closest('[role="dialog"], [contenteditable="true"]') ||
        (link.target && link.target !== '_self') ||
        link.origin !== location.origin ||
        !publicRoute.test(link.pathname)
      )
        return;
      begin(link.pathname);
    }
    document.addEventListener('click', onLink);
    return () => document.removeEventListener('click', onLink);
  }, [begin]);

  const id = turn?.id;
  const finish = useCallback(() => {
    setTurn((live) =>
      live && live.id === id && !live.finished ? { ...live, finished: true } : live,
    );
  }, [id]);

  useEffect(() => {
    if (id === undefined) return;
    const dismiss = () => setTurn((live) => (live?.id === id ? null : live));
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTurn((live) => (live?.id === id ? { ...live, finished: true, dismissed: true } : live));
      }
    };
    const preference = window.matchMedia(motion);
    const updateMotion = () => {
      if (preference.matches) finish();
    };
    // A disabled animation or lost animationend must not strand the cover.
    const fallback = window.setTimeout(finish, 1650);
    const deadline = window.setTimeout(dismiss, 30000);
    window.addEventListener('keydown', escape);
    window.addEventListener('popstate', dismiss);
    window.addEventListener('pagehide', dismiss);
    preference.addEventListener('change', updateMotion);
    return () => {
      window.clearTimeout(fallback);
      window.clearTimeout(deadline);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('popstate', dismiss);
      window.removeEventListener('pagehide', dismiss);
      preference.removeEventListener('change', updateMotion);
    };
  }, [id, finish]);

  useEffect(() => {
    if (!turn?.finished || navigating) return;
    if (path === turn.from) {
      // A controlled push has settled back on its source (for example, a
      // redirect). A plain Next link owns a separate transition, so its
      // pending state is unknown until the pathname actually changes.
      if (!turn.controlled) return;
      const retry = window.setTimeout(() => {
        if (window.location.pathname === turn.from) {
          setTurn((live) => (live?.id === turn.id ? null : live));
        }
      }, 500);
      return () => window.clearTimeout(retry);
    }
    // A committed pathname can still be showing the route's streamed fallback.
    const check = () => {
      if (document.querySelector('[data-paper-boundary]')) return;
      setTurn((live) => (live?.id === turn.id ? null : live));
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    const frame = requestAnimationFrame(check);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [path, navigating, turn]);

  return (
    <TurnPageContext.Provider value={turnPage}>
      <ShijingNavigation onNavigate={turnPage} />
      <WindowCover.Provider value={turn ? (turn.dismissed ? 'dismissed' : 'covered') : null}>
        {children}
      </WindowCover.Provider>
      <ShijingFooter />
      {turn &&
        !turn.dismissed &&
        createPortal(
          <div className={styles.pending} data-paper-transition="" key={turn.id}>
            <PaperWindow paused onEntryEnd={finish} entryDone={turn.finished} />
            <p role="status">正在翻页…</p>
          </div>,
          document.body,
        )}
    </TurnPageContext.Provider>
  );
}

