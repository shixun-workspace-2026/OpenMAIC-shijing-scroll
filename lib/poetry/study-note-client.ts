'use client';

import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { StudyNoteTag, StudyPoemContext } from './study-note-types';

export const studyIdentity = () => {
  const auth = useShijingAuth.getState();
  return `${auth.authVersion}:${auth.ownerId}`;
};

export class StudyNoteRequestError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

export async function noteRequest<T>(
  path: string,
  init?: RequestInit,
  endpoint = '/api/poetry/notes',
): Promise<T> {
  const identity = studyIdentity();
  const response = await fetch(`${endpoint}${path}`, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => null);
  if (identity !== studyIdentity())
    throw new StudyNoteRequestError('账号已切换，请重新打开札记。', 401);
  if (!response.ok)
    throw new StudyNoteRequestError(
      typeof data?.error === 'string' ? data.error : '札记暂时无法加载，请重试。',
      response.status,
    );
  return data as T;
}

const eventName = 'shijing-study-notes-changed';
const channelName = 'shijing-study-notes';
export function notesChanged() {
  window.dispatchEvent(new Event(eventName));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage('changed');
    channel.close();
  } else {
    try {
      localStorage.setItem(eventName, String(Date.now()));
    } catch {
      /* focus refresh remains available */
    }
  }
}
export function subscribeNotesChanged(callback: () => void) {
  const focus = () => {
    if (document.visibilityState === 'visible') callback();
  };
  const storage = (event: StorageEvent) => {
    if (event.key === eventName) callback();
  };
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;
  if (channel) channel.onmessage = callback;
  window.addEventListener(eventName, callback);
  window.addEventListener('focus', focus);
  window.addEventListener('storage', storage);
  document.addEventListener('visibilitychange', focus);
  return () => {
    channel?.close();
    window.removeEventListener(eventName, callback);
    window.removeEventListener('focus', focus);
    window.removeEventListener('storage', storage);
    document.removeEventListener('visibilitychange', focus);
  };
}

const normalizeVerse = (s: string) =>
  s.normalize('NFC').replace(/[\s，。！？；：、,.!?;:'"“”‘’]/gu, '');
export function matchStudyVerse(context: StudyPoemContext | null, text: string): number | null {
  if (!context || !normalizeVerse(text)) return null;
  const matches = context.verses.filter((v) => normalizeVerse(v.text) === normalizeVerse(text));
  return matches.length === 1 ? matches[0].index : null;
}
export interface StudyNoteDraft {
  id: string;
  content: string;
  tag: StudyNoteTag | null;
  revision: number;
  verseIndex: number | null;
}
export const draftKey = (owner: string, poem: string, target: string) =>
  `shijing-study-draft:v1:${encodeURIComponent(owner)}:${encodeURIComponent(poem)}:${target}`;
export function validDraft(value: unknown): value is StudyNoteDraft {
  if (!value || typeof value !== 'object') return false;
  const d = value as StudyNoteDraft;
  return (
    typeof d.id === 'string' &&
    typeof d.content === 'string' &&
    d.content.length <= 5000 &&
    (d.tag === null || ['insight', 'imagery', 'question', 'exam'].includes(d.tag)) &&
    Number.isInteger(d.revision) &&
    d.revision >= 0 &&
    (d.verseIndex === null || (Number.isInteger(d.verseIndex) && d.verseIndex >= 0))
  );
}
export async function exportStudyNotes(poemKey?: string) {
  const identity = studyIdentity();
  const response = await fetch(
    `/api/poetry/notes/export${poemKey ? `?poemKey=${encodeURIComponent(poemKey)}` : ''}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || '导出失败，请重试。');
  }
  const blob = await response.blob();
  if (identity !== studyIdentity()) throw new Error('账号已切换，请重新导出。');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = poemKey ? '诗境-本诗札记.md' : '诗境-全部札记.md';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
