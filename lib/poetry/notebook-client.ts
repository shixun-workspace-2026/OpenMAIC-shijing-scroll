'use client';
import { noteRequest, studyIdentity } from './study-note-client';
import type { ExcerptKind, NotebookSource } from './notebook-types';
import { notebookSourceHref } from './notebook-source';
import { safeRandomUUID } from '@/lib/utils/random-uuid';
export const notebookRequest = <T>(path: string, init?: RequestInit) =>
  noteRequest<T>(path, init, '/api/poetry/notebooks');
export async function uploadNotebookImage(file: File, notebookId: string, signal: AbortSignal) {
  const body = new FormData();
  body.append('notebookId', notebookId);
  body.append('file', file);
  const result = await notebookRequest<{ image: { id: string; alt: string } }>('/images', {
    method: 'POST',
    body,
    signal,
  });
  return result.image;
}
export interface ExcerptIntent {
  stageId: string;
  kind: ExcerptKind;
  text: string;
  sceneId?: string | null;
  poemTitle?: string;
  poemAuthor?: string;
  verseKey?: string | null;
  label?: string;
}
export const excerptEvent = 'shijing-notebook-excerpt';
export const readingExcerptEvent = 'shijing-reading-notebook-excerpt';
export function requestReadingNotebookExcerpt(source: Omit<NotebookSource, 'id'>) {
  const identity = studyIdentity();
  let remaining = source.text;
  while (remaining.length) {
    let end = Math.min(20000, remaining.length);
    if (end < remaining.length && /[\uD800-\uDBFF]/u.test(remaining[end - 1])) end--;
    window.dispatchEvent(new CustomEvent(readingExcerptEvent, {
      detail: { source: { ...source, text: remaining.slice(0, end) }, identity, requestId: safeRandomUUID() },
    }));
    remaining = remaining.slice(end);
  }
}
export function requestNotebookExcerpt(intent: ExcerptIntent) {
  window.dispatchEvent(
    new CustomEvent(excerptEvent, {
      detail: { ...intent, identity: studyIdentity(), requestId: safeRandomUUID() },
    }),
  );
}
export async function downloadNotebooks(id?: string) {
  const identity = studyIdentity();
  const response = await fetch(
    `/api/poetry/notebooks?view=export${id ? `&id=${encodeURIComponent(id)}` : ''}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    const d = await response.json().catch(() => null);
    throw new Error(d?.error || '导出失败，请重试。');
  }
  const blob = await response.blob();
  if (studyIdentity() !== identity) throw new Error('账号已切换，请重新导出。');
  downloadMarkdown(blob, id ? '诗境-札记.md' : '诗境-全部札记.md');
}
export function downloadMarkdown(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const notebookDraftKey = (owner: string) =>
  `shijing-notebook-drafts:v2:${encodeURIComponent(owner)}`;
export function sourceHref(s: NotebookSource) {
  return notebookSourceHref(s);
}
