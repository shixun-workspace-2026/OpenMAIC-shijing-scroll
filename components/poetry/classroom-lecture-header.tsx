'use client';

import Link from 'next/link';
import { ArrowLeft, BookOpen, ChevronDown, MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { SHIJING_NAVIGATION_ENTRIES } from '@/lib/poetry/navigation-entries';
import { ShijingAuthMenu } from './auth-menu';
import { ShijingBgmControl } from './shijing-bgm-control';
import { ShijingGuideTrigger } from './shijing-usage-guide';
import styles from './classroom-lecture-header.module.css';

export function ClassroomLectureHeader({
  courseName, sceneTitle, exitLabel, onExit, modeSwitch, courseActions, attribution, petAnchor,
}: {
  courseName: string;
  sceneTitle: string;
  exitLabel: string;
  onExit: () => void;
  modeSwitch: ReactNode;
  courseActions: ReactNode;
  attribution?: string;
  petAnchor?: ReactNode;
}) {
  const header = useRef<HTMLElement>(null);
  const directory = useRef<HTMLDetailsElement>(null);
  const more = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      if (event.type !== 'keydown' && event.target instanceof Node && header.current?.contains(event.target)) return;
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      for (const ref of [directory, more]) {
        if (!ref.current?.open) continue;
        ref.current.open = false;
        if (event instanceof KeyboardEvent) ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  return (
    <header ref={header} className={styles.header} data-classroom-compact-header>
      <button type="button" className={styles.back} onClick={onExit} title={exitLabel} aria-label={exitLabel} data-testid="classroom-exit">
        <ArrowLeft size={19} aria-hidden="true" />
      </button>
      <details ref={directory} className={styles.directory} onToggle={(event) => {
        if (event.currentTarget.open && more.current) more.current.open = false;
      }}>
        <summary className={styles.brand} aria-label="诗境导航菜单">
          <span className={styles.mark}><BookOpen size={17} aria-hidden="true" /></span>
          <span className={styles.brandName}>诗境</span><ChevronDown size={14} aria-hidden="true" />
        </summary>
        <nav className={styles.navigation} aria-label="诗境导航">
          {SHIJING_NAVIGATION_ENTRIES.map(([href, label]) => (
            <Link key={href} href={href} aria-current={href === '/classrooms' ? 'page' : undefined}
              onClick={() => { if (directory.current) directory.current.open = false; }}>
              {label}
            </Link>
          ))}
        </nav>
      </details>
      <div className={styles.heading} title={[courseName, sceneTitle, attribution].filter(Boolean).join(' · ')}>
        <span className={styles.course}>{courseName}</span>
        <span className={styles.separator} aria-hidden="true">·</span>
        <h1>{sceneTitle || courseName}</h1>
      </div>
      <div className={styles.modeSwitch}>{modeSwitch}</div>
      {petAnchor}
      <details ref={more} className={styles.more} onToggle={(event) => {
        if (event.currentTarget.open && directory.current) directory.current.open = false;
      }}>
        <summary className={styles.moreButton} aria-label="课堂更多操作" title="课堂更多操作">
          <MoreHorizontal size={21} aria-hidden="true" />
        </summary>
        <div className={styles.morePanel}>
          <ShijingBgmControl compact />
          <ShijingGuideTrigger section="classroom" showLabel className={styles.guideButton} />
          <div className={styles.courseActions}><span>课件与导出</span>{courseActions}</div>
        </div>
      </details>
      <div className={styles.account}><ShijingAuthMenu compact /></div>
    </header>
  );
}
