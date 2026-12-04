'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, BookOpen, LoaderCircle } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import styles from './generation-preview.module.css';

export function GenerationShell({
  children,
  onBack,
  disabled = false,
}: {
  children: ReactNode;
  onBack?: () => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span className={styles.seal} aria-hidden="true">
            诗
          </span>
          诗境
        </Link>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <ShijingBgmControl compact />
          {onBack ? (
            <button type="button" className={styles.back} disabled={disabled} onClick={onBack}>
              <ArrowLeft />
              {t('generation.backToHome')}
            </button>
          ) : (
            <Link href="/" className={styles.back}>
              <ArrowLeft />
              {t('generation.backToHome')}
            </Link>
          )}
        </div>
      </header>
      {children}
    </main>
  );
}

export function GenerationNotice({
  title,
  description,
  loading = false,
}: {
  title: string;
  description?: string;
  loading?: boolean;
}) {
  const { t } = useI18n();
  return (
    <GenerationShell>
      <section className={styles.notice} aria-live="polite">
        {loading ? <LoaderCircle className={styles.spin} /> : <BookOpen />}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {!loading && (
          <Link href="/poems" className={styles.secondary}>
            {t('poetry.choose')}
          </Link>
        )}
      </section>
    </GenerationShell>
  );
}
