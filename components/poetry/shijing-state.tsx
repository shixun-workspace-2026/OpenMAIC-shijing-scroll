'use client';

import { useContext, type ReactNode } from 'react';
import { PaperWindow, WindowCover } from './paper-window';
import { BookX, RefreshCw } from 'lucide-react';
import styles from './shijing-state.module.css';

interface ShijingStateProps {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  detail?: string;
  action?: ReactNode;
  fullPage?: boolean;
}

export function ShijingState({ kind, title, detail, action, fullPage }: ShijingStateProps) {
  const covered = useContext(WindowCover);
  if (covered && kind === 'loading') {
    return (
      <div data-paper-boundary="" hidden={covered === 'covered'} className={styles.scene}>
        <p role="status">{title}</p>
      </div>
    );
  }
  const Icon = kind === 'empty' ? BookX : RefreshCw;
  const Container = fullPage ? 'main' : 'section';
  const Heading = fullPage ? 'h1' : 'h2';
  return (
    <Container className={styles.scene} data-page={fullPage} data-kind={kind} lang="zh-CN">
      {kind === 'loading' && fullPage && <PaperWindow />}
      <div role={kind === 'error' ? 'alert' : 'status'} aria-atomic="true">
        {kind !== 'loading' && <Icon size={28} aria-hidden="true" />}
        <Heading>{title}</Heading>
        {detail && <p>{detail}</p>}
      </div>
      {action && <div className={styles.actions}>{action}</div>}
    </Container>
  );
}
