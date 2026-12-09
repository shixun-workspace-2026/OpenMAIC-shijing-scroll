'use client';

import { FileSearch } from 'lucide-react';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';
import styles from './ai-evidence-drawer.module.css';

interface Props {
  readonly traceId?: string;
  readonly model?: string;
  readonly evidence?: readonly AiChatEvidenceItem[];
}

export function AiEvidenceDrawer({ model, evidence }: Props) {
  const items = evidence ?? [];
  if (items.length === 0) return null;

  return (
    <details className={styles.drawer}>
      <summary className={styles.summary}>
        <FileSearch size={13} aria-hidden="true" />
        <span>回答依据（{items.length} 条）</span>
      </summary>
      <div className={styles.body}>
        {model && (
          <p className={styles.meta}>
            模型：<code>{model}</code>
          </p>
        )}
        {items.length > 0 ? (
          <ul className={styles.list}>
            {items.map((item, idx) => (
              <li key={`${item.source}-${idx}`} className={styles.item}>
                <div className={styles.itemHead}>
                  <span className={styles.sourceBadge}>{item.source}</span>
                  <strong className={styles.itemTitle}>{item.title}</strong>
                </div>
                <p className={styles.snippet}>{item.snippet}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>本次回答已记录至审计日志，未附加外部检索片段。</p>
        )}
      </div>
    </details>
  );
}
