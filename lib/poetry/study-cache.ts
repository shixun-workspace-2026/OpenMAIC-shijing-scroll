'use client';

import type { RunSnapshot } from '@/lib/generation-run-client/types';
import type { ShelfPoem } from '@/lib/poetry/reading-shelf';
import type { StageListItem } from '@/lib/utils/stage-storage';

export interface StageMediaSummary {
  runId: string;
  failedCount: number;
  pendingCount: number;
  totalCount: number;
}

export interface StudyData {
  stages: StageListItem[];
  runs: RunSnapshot[];
  stageRuns?: Record<string, StageMediaSummary>;
  stageCovers?: Record<string, string>;
}

const STUDY_CACHE_TTL_MS = 5 * 60_000;
const STUDY_SESSION_STORAGE_KEY = 'shijing:study-cache:v1';

interface CachedStudyEntry {
  ownerKey: string;
  data: StudyData;
  fetchedAt: number;
}

interface CachedShelfEntry {
  ownerKey: string;
  saved: ShelfPoem[];
  fetchedAt: number;
}

// Keep at most one active owner in memory so switching accounts / logging out
// immediately discards the previous owner's snapshot.
let cachedStudy: CachedStudyEntry | null = null;
let cachedShelf: CachedShelfEntry | null = null;
let inflightStudy: { ownerKey: string; promise: Promise<StudyData> } | null = null;

function readSessionStudy(ownerKey: string): CachedStudyEntry | null {
  if (typeof window === 'undefined' || !ownerKey) return null;
  try {
    const raw = window.sessionStorage.getItem(STUDY_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStudyEntry> | null;
    if (
      !parsed ||
      parsed.ownerKey !== ownerKey ||
      typeof parsed.fetchedAt !== 'number' ||
      !parsed.data ||
      !Array.isArray(parsed.data.stages) ||
      !Array.isArray(parsed.data.runs)
    ) {
      return null;
    }
    if (Date.now() - parsed.fetchedAt > STUDY_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(STUDY_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed as CachedStudyEntry;
  } catch {
    return null;
  }
}

function writeSessionStudy(entry: CachedStudyEntry): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STUDY_SESSION_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore quota / privacy mode failures.
  }
}

function clearSessionStudy(ownerKey?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!ownerKey) {
      window.sessionStorage.removeItem(STUDY_SESSION_STORAGE_KEY);
      return;
    }
    const raw = window.sessionStorage.getItem(STUDY_SESSION_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { ownerKey?: string } | null;
    if (!parsed || parsed.ownerKey === ownerKey) {
      window.sessionStorage.removeItem(STUDY_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures.
  }
}

function normalizeStudyData(result: StudyData): StudyData {
  return {
    ...result,
    stages: [...result.stages].sort((a, b) => b.updatedAt - a.updatedAt),
  };
}

export function readCachedPersonalStudy(ownerKey: string): StudyData | null {
  if (!ownerKey) return null;
  if (cachedStudy && cachedStudy.ownerKey === ownerKey) {
    if (Date.now() - cachedStudy.fetchedAt <= STUDY_CACHE_TTL_MS) {
      return cachedStudy.data;
    }
    cachedStudy = null;
    clearSessionStudy(ownerKey);
    return null;
  }
  const fromSession = readSessionStudy(ownerKey);
  if (fromSession) {
    cachedStudy = fromSession;
    return fromSession.data;
  }
  return null;
}

export function writeCachedPersonalStudy(ownerKey: string, data: StudyData): StudyData {
  const normalized = normalizeStudyData(data);
  if (ownerKey) {
    const entry: CachedStudyEntry = { ownerKey, data: normalized, fetchedAt: Date.now() };
    cachedStudy = entry;
    writeSessionStudy(entry);
  }
  return normalized;
}

export function invalidatePersonalStudyCache(ownerKey?: string): void {
  if (!ownerKey || cachedStudy?.ownerKey === ownerKey) {
    cachedStudy = null;
  }
  clearSessionStudy(ownerKey);
  if (!ownerKey || cachedShelf?.ownerKey === ownerKey) {
    cachedShelf = null;
  }
  if (!ownerKey || inflightStudy?.ownerKey === ownerKey) {
    inflightStudy = null;
  }
}

export function readCachedStudyShelf(ownerKey: string): ShelfPoem[] | null {
  if (!ownerKey || !cachedShelf || cachedShelf.ownerKey !== ownerKey) return null;
  if (Date.now() - cachedShelf.fetchedAt > STUDY_CACHE_TTL_MS) {
    cachedShelf = null;
    return null;
  }
  return cachedShelf.saved;
}

export function writeCachedStudyShelf(ownerKey: string, saved: ShelfPoem[]): void {
  if (!ownerKey) return;
  cachedShelf = { ownerKey, saved, fetchedAt: Date.now() };
}

async function fetchMineFromServer(): Promise<StudyData> {
  const response = await fetch('/api/poetry/mine', {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' ? payload.error : '书斋加载失败，请稍后重试。',
    );
  }
  return normalizeStudyData(payload as StudyData);
}

/**
 * Loads `/api/poetry/mine` for `ownerKey`, deduplicating concurrent callers
 * (such as an in-flight idle preload when the user navigates directly to `/mine`).
 */
export function loadPersonalStudy(
  ownerKey: string,
  options?: { force?: boolean; isStillCurrent?: () => boolean },
): Promise<StudyData> {
  if (!options?.force && inflightStudy?.ownerKey === ownerKey) {
    return inflightStudy.promise;
  }
  const promise = fetchMineFromServer()
    .then((data) => {
      if (!options?.isStillCurrent || options.isStillCurrent()) {
        writeCachedPersonalStudy(ownerKey, data);
      }
      return data;
    })
    .finally(() => {
      if (inflightStudy?.promise === promise) {
        inflightStudy = null;
      }
    });
  inflightStudy = { ownerKey, promise };
  return promise;
}

/**
 * Silent background warmup triggered on site idle / nav hover so the very first
 * visit to `/mine` renders immediately from cache.
 */
export async function prefetchPersonalStudy(
  ownerKey: string,
  isStillCurrent?: () => boolean,
): Promise<StudyData | null> {
  if (!ownerKey) return null;
  const existing = readCachedPersonalStudy(ownerKey);
  if (existing) return existing;
  try {
    return await loadPersonalStudy(ownerKey, { isStillCurrent });
  } catch {
    return null;
  }
}
