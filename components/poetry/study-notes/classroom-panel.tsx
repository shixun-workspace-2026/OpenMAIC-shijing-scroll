'use client';

import { useState } from 'react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import type {
  StudyNoteSummary,
  StudyNotesPage,
  StudyPoemContext,
} from '@/lib/poetry/study-note-types';
import { StudyNoteEditor } from './editor';
import { StudyNoteList } from './note-list';
import { useNotesResource } from './use-study-notes';
import styles from './study-notes.module.css';

export function useClassroomStudyNotes(
  stageId: string,
  localContext?: StudyPoemContext | null,
) {
  const poem = useNotesResource<{ context: StudyPoemContext }>(
    !localContext && stageId ? `/context?stageId=${encodeURIComponent(stageId)}` : null,
  );
  const context = localContext ?? poem.data?.context ?? null;
  const summary = useNotesResource<StudyNoteSummary>(
    context
      ? `?view=sources&poemKey=${encodeURIComponent(context.poemKey)}&poemTitle=${encodeURIComponent(context.title)}&poemAuthor=${encodeURIComponent(context.author)}`
      : null,
    '/api/poetry/notebooks',
  );
  const [request, setRequest] = useState<
    { index: number | null; nonce: number; identity: string } | undefined
  >();
  const annotate = (index: number | null) =>
    setRequest((prev) => ({ index, nonce: (prev?.nonce ?? 0) + 1, identity: poem.identity }));
  return {
    context,
    summary: summary.data,
    summaryError: summary.error,
    loading: poem.loading,
    error: poem.error,
    reload: () => {
      poem.reload();
      summary.reload();
    },
    identity: poem.identity,
    signedIn: poem.signedIn,
    request: request?.identity === poem.identity ? request : undefined,
    annotate,
  };
}
export type ClassroomStudyNotes = ReturnType<typeof useClassroomStudyNotes>;
export function StudyNotesPanel({ controller }: { controller: ClassroomStudyNotes }) {
  const { context, summary, identity, request, signedIn } = controller;
  const [allAfter, setAllAfter] = useState(0);
  const verseKey =
    request && request.nonce > allAfter && request.index !== null
      ? context?.verses[request.index]?.key
      : undefined;
  const filterKey = `${context?.poemKey}:${verseKey ?? ''}`;
  const [pagination, setPagination] = useState({ key: filterKey, page: 1 });
  const page = pagination.key === filterKey ? pagination.page : 1;
  const setPage = (next: number) => setPagination({ key: filterKey, page: next });
  const list = useNotesResource<StudyNotesPage>(
    context
      ? `?view=notes&poemKey=${encodeURIComponent(context.poemKey)}${verseKey ? `&verseKey=${encodeURIComponent(verseKey)}` : ''}&page=${page}&pageSize=20`
      : null,
  );
  if (!signedIn)
    return (
      <div className={styles.scope}>
        <p className={styles.hint}>登录后，将诗边批注收入自己的书斋。</p>
        <ShijingAuthMenu triggerLabel="登录后保存札记" />
      </div>
    );
  if (controller.loading)
    return (
      <p className={styles.hint} role="status">
        正在打开本诗札记…
      </p>
    );
  if (controller.error)
    return (
      <div className={styles.scope}>
        <p className={styles.error} role="alert">
          {controller.error}
        </p>
        <button type="button" onClick={controller.reload}>
          重新加载
        </button>
      </div>
    );
  if (!context) return <p className={styles.hint}>正在核对诗篇信息…</p>;
  return (
    <section
      className={styles.scope}
      aria-label="本诗读书札记"
      key={`${identity}:${context.poemKey}`}
    >
      <div className={styles.panelHeading}>
        <span>本诗 {summary?.total ?? '—'} 条</span>
        <button type="button" onClick={() => controller.annotate(null)}>
          写整诗随笔
        </button>
      </div>
      {context.sourceKind === 'legacy' && (
        <p className={styles.hint}>来自旧课堂，本课堂独立整理；可先写整诗随笔。</p>
      )}
      {controller.summaryError && (
        <p className={styles.error} role="alert">
          札记计数暂不可用。
          <button type="button" onClick={controller.reload}>
            重试
          </button>
        </p>
      )}
      <StudyNoteEditor
        key={`${identity}:${context.poemKey}`}
        context={context}
        request={request}
        onSaved={() => {
          list.reload();
          controller.reload();
        }}
      />
      {verseKey && (
        <div className={styles.panelHeading}>
          <span>当前诗句的批注</span>
          <button type="button" onClick={() => setAllAfter(request?.nonce ?? 0)}>
            查看全诗札记
          </button>
        </div>
      )}
      {list.error ? (
        <p className={styles.error} role="alert">
          {list.error}{' '}
          <button type="button" onClick={list.reload}>
            重试
          </button>
        </p>
      ) : list.data ? (
        <>
          {list.data.notes.length ? (
            <StudyNoteList notes={list.data.notes} onChanged={list.reload} />
          ) : (
            <p className={styles.empty}>尚无札记，记下你读到的第一点诗意。</p>
          )}
          <NotesPagination page={page} total={list.data.total} pageSize={20} onPage={setPage} />
        </>
      ) : (
        <p className={styles.hint}>正在翻阅札记…</p>
      )}
    </section>
  );
}
export function NotesPagination({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.ceil(total / pageSize);
  if (pages < 2) return null;
  return (
    <nav className={styles.pagination} aria-label="札记分页">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        上一页
      </button>
      <span>
        {page} / {pages}
      </span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        下一页
      </button>
    </nav>
  );
}
