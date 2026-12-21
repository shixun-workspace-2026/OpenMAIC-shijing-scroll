'use client';

import { useId, useRef, useState } from 'react';
import { requestNotebookExcerpt } from '@/lib/poetry/notebook-client';
import styles from './fengqiao-bell-exercise.module.css';

export function FengqiaoBellExercise({ stageId, pause, className }: {
  stageId: string;
  pause: () => void;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [step, setStep] = useState<'source' | 'arrival' | 'done'>('source');
  const [hint, setHint] = useState('');
  const [reflection, setReflection] = useState('');
  const select = (place: 'temple' | 'boat') => {
    if (step === 'source' && place === 'temple') {
      setStep('arrival');
      setHint('钟声从寒山寺传出。谁在夜里听见了它？');
    } else if (step === 'arrival' && place === 'boat') {
      setStep('done');
      setHint('钟声从远处的寒山寺传到近处的客船。一个「到」字，让人听见旅人的夜。');
    } else if (step !== 'done') {
      setHint(step === 'source' ? '客船是听见钟声的地方。再找找钟声从哪里来。' : '寒山寺是钟声的来处。再找找诗人在哪里听见它。');
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => {
        pause();
        dialog.current?.showModal();
      }}>寻钟声</button>
      <dialog className={styles.dialog} ref={dialog} aria-labelledby={titleId}>
        <header className={styles.heading}>
          <h2 id={titleId}>夜半寻钟声</h2>
          <button type="button" onClick={() => dialog.current?.close()}>返回课堂</button>
        </header>
        <p>姑苏城外寒山寺，夜半钟声<mark data-found={step === "done"}>到</mark>客船。</p>
        <div className={styles.landscape} data-found={step === "done"}>
          <button type="button" className={styles.temple} disabled={step === "done"} onClick={() => select("temple")}>
            远岸 · 寒山寺
          </button>
          <button type="button" className={styles.boat} disabled={step === "done"} onClick={() => select("boat")}>
            江上 · 客船
          </button>
        </div>
        <p className={styles.feedback} role="status">{hint || "先点钟声从哪里来，再点它传到了哪里。"}</p>
        {step === "done" && (
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!reflection.trim()) return;
            requestNotebookExcerpt({
              stageId, kind: "classroom", poemTitle: "枫桥夜泊", poemAuthor: "张继",
              text: "姑苏城外寒山寺，夜半钟声到客船。\n我的理解：" + reflection.trim(),
              label: "样课练习 · 夜半寻钟声",
            });
            dialog.current?.close();
          }}>
            <label>你怎样理解这个「到」字？
              <textarea rows={2} value={reflection} required maxLength={500} onChange={(event) => setReflection(event.target.value)} />
            </label>
            <button type="submit" disabled={!reflection.trim()}>把理解收入札记</button>
            <button type="button" onClick={() => { setStep("source"); setHint(""); }}>再试一次</button>
          </form>
        )}
      </dialog>
    </>
  );
}
