'use client';
import { useState } from 'react';
import { requestNotebookExcerpt, type ExcerptIntent } from '@/lib/poetry/notebook-client';
import { useStageStore } from '@/lib/store/stage';
import styles from './study-notes.module.css';
export function NotebookExcerptButton({
  text,
  kind,
  sceneId,
  stageId,
  label,
  onAdded,
}: Omit<Pick<ExcerptIntent, 'text' | 'kind' | 'sceneId' | 'stageId' | 'label'>, 'stageId'> & {
  stageId?: string;
  onAdded?: () => void;
}) {
  const currentStage = useStageStore((s) => s.stage?.id);
  const [added, setAdded] = useState(false);
  const id = stageId ?? currentStage;
  if (!id || !text.trim()) return null;
  return (
    <button
      type="button"
      className={styles.excerptButton}
      aria-label={`摘录${kind === 'answer' ? '先生回答' : '课堂讲解'}到札记`}
      onClick={() => {
        requestNotebookExcerpt({ stageId: id, sceneId, kind, text, label });
        setAdded(true);
        onAdded?.();
      }}
    >
      {added ? '再摘录到札记' : '摘录到札记'}
    </button>
  );
}
