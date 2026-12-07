'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, BookOpen, LoaderCircle } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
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
      {onBack && (
        <div className={styles.header}>
            <button type="button" className={styles.back} disabled={disabled} onClick={onBack}>
              <ArrowLeft aria-hidden="true" />
              {t('generation.backToHome')}
            </button>
        </div>
      )}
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
