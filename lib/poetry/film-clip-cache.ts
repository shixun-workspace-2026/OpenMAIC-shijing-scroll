'use client';

import { observeAssetReplacements } from '@/lib/media/asset-replacement-events';

/**
 * Two-tier browser cache for poetry film video clips & bespoke BGM tracks:
 * - Tier 1: In-memory LRU Map (0ms synchronous hit when navigating back/forth
 *   between classrooms, plaza, and personal study in the same tab).
 * - Tier 2: Dedicated IndexedDB (`shijing_film_clip_cache_v1`) so clips survive
 *   page reloads and tab reopens even on plain HTTP origins where Cache Storage
 *   API (`window.caches`) is unavailable.
 *
 * Subscribes to `observeAssetReplacements` so in-place asset replacements
 * immediately evict stale entries from both tiers.
 */

export interface CachedFilmClip {
  readonly blob: Blob;
  readonly mediaKind: 'video' | 'image';
  readonly durationMs: number;
}

export interface CachedFilmBgm {
  readonly blob: Blob;
  readonly title: string;
  readonly meanVolumeDb: number;
}

interface MemoryClipEntry extends CachedFilmClip {
  readonly ref: string;
  readonly byteSize: number;
  lastUsedAt: number;
}

interface MemoryBgmEntry extends CachedFilmBgm {
  readonly byteSize: number;
  lastUsedAt: number;
}

interface StoredClipRecord {
  readonly key: string;
  readonly ref: string;
  readonly blob: Blob;
  readonly mediaKind: 'video' | 'image';
  readonly durationMs: number;
  readonly byteSize: number;
  readonly lastUsedAt: number;
}

interface StoredBgmRecord {
  readonly key: string;
  readonly blob: Blob;
  readonly title: string;
  readonly meanVolumeDb: number;
  readonly byteSize: number;
  readonly lastUsedAt: number;
}

const IDB_NAME = 'shijing_film_clip_cache_v1';
const IDB_VERSION = 1;
const STORE_CLIPS = 'clips';
const STORE_BGM = 'bgm';

const MAX_MEMORY_CLIPS = 32;
const MAX_MEMORY_CLIP_BYTES = 200 * 1024 * 1024; // 200 MB
const MAX_MEMORY_BGMS = 16;

const MAX_IDB_CLIPS = 48;
const MAX_IDB_CLIP_BYTES = 350 * 1024 * 1024; // 350 MB
const MAX_IDB_BGMS = 24;

const memoryClips = new Map<string, MemoryClipEntry>();
const memoryBgms = new Map<string, MemoryBgmEntry>();
const inFlightClipReads = new Map<string, Promise<CachedFilmClip | null>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let replacementObserverBound = false;

export function filmClipCacheKey(stageId: string, videoRef: string): string {
  return `${stageId}::${videoRef}`;
}

const FILM_BGM_CACHE_VERSION = 'v2';

export function filmBgmCacheKey(stageId: string | undefined, title: string | undefined): string {
  return `bgm:${FILM_BGM_CACHE_VERSION}:${(stageId ?? '').trim()}::${(title ?? '').trim()}`;
}

function ensureReplacementObserver(): void {
  if (replacementObserverBound || typeof window === 'undefined') return;
  replacementObserverBound = true;
  observeAssetReplacements((ref) => {
    void invalidateFilmClipCacheByRef(ref);
  });
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_CLIPS)) {
            const store = db.createObjectStore(STORE_CLIPS, { keyPath: 'key' });
            store.createIndex('lastUsedAt', 'lastUsedAt', { unique: false });
            store.createIndex('ref', 'ref', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_BGM)) {
            const store = db.createObjectStore(STORE_BGM, { keyPath: 'key' });
            store.createIndex('lastUsedAt', 'lastUsedAt', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function evictMemoryClipsIfNeeded(): void {
  let totalBytes = 0;
  for (const entry of memoryClips.values()) totalBytes += entry.byteSize;
  if (memoryClips.size <= MAX_MEMORY_CLIPS && totalBytes <= MAX_MEMORY_CLIP_BYTES) return;

  const entries = [...memoryClips.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
  for (const [key, entry] of entries) {
    if (memoryClips.size <= MAX_MEMORY_CLIPS && totalBytes <= MAX_MEMORY_CLIP_BYTES) break;
    memoryClips.delete(key);
    totalBytes -= entry.byteSize;
  }
}

function evictMemoryBgmsIfNeeded(): void {
  if (memoryBgms.size <= MAX_MEMORY_BGMS) return;
  const entries = [...memoryBgms.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
  while (memoryBgms.size > MAX_MEMORY_BGMS && entries.length > 0) {
    const oldest = entries.shift();
    if (oldest) memoryBgms.delete(oldest[0]);
  }
}

function setMemoryClip(key: string, ref: string, value: CachedFilmClip): void {
  memoryClips.delete(key);
  memoryClips.set(key, {
    ...value,
    ref,
    byteSize: value.blob.size,
    lastUsedAt: Date.now(),
  });
  evictMemoryClipsIfNeeded();
}

function setMemoryBgm(key: string, value: CachedFilmBgm): void {
  memoryBgms.delete(key);
  memoryBgms.set(key, {
    ...value,
    byteSize: value.blob.size,
    lastUsedAt: Date.now(),
  });
  evictMemoryBgmsIfNeeded();
}

/** Synchronous Tier-1 lookup so returning to a recently viewed poem renders with 0ms flash. */
export function peekCachedFilmClip(stageId: string, videoRef: string): CachedFilmClip | null {
  ensureReplacementObserver();
  const key = filmClipCacheKey(stageId, videoRef);
  const hit = memoryClips.get(key);
  if (!hit || hit.blob.size === 0) return null;
  hit.lastUsedAt = Date.now();
  return { blob: hit.blob, mediaKind: hit.mediaKind, durationMs: hit.durationMs };
}

export async function getCachedFilmClip(
  stageId: string,
  videoRef: string,
): Promise<CachedFilmClip | null> {
  ensureReplacementObserver();
  const mem = peekCachedFilmClip(stageId, videoRef);
  if (mem) return mem;

  const key = filmClipCacheKey(stageId, videoRef);
  const pending = inFlightClipReads.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<CachedFilmClip | null> => {
    const db = await openCacheDb();
    if (!db) return null;
    try {
      const record = await new Promise<StoredClipRecord | undefined>((resolve) => {
        const tx = db.transaction(STORE_CLIPS, 'readonly');
        const req = tx.objectStore(STORE_CLIPS).get(key);
        req.onsuccess = () => resolve(req.result as StoredClipRecord | undefined);
        req.onerror = () => resolve(undefined);
      });
      if (!record?.blob || record.blob.size === 0) return null;
      const result: CachedFilmClip = {
        blob: record.blob,
        mediaKind: record.mediaKind,
        durationMs: record.durationMs,
      };
      setMemoryClip(key, videoRef, result);
      // Touch lastUsedAt asynchronously so active clips stay warm in LRU
      try {
        const touchTx = db.transaction(STORE_CLIPS, 'readwrite');
        touchTx.objectStore(STORE_CLIPS).put({ ...record, lastUsedAt: Date.now() });
      } catch {
        // Ignore touch error
      }
      return result;
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightClipReads.delete(key);
  });

  inFlightClipReads.set(key, promise);
  return promise;
}

async function trimIdbClips(db: IDBDatabase): Promise<void> {
  try {
    const records = await new Promise<Array<{ key: string; byteSize: number; lastUsedAt: number }>>(
      (resolve) => {
        const list: Array<{ key: string; byteSize: number; lastUsedAt: number }> = [];
        const tx = db.transaction(STORE_CLIPS, 'readonly');
        const cursorReq = tx.objectStore(STORE_CLIPS).index('lastUsedAt').openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve(list);
            return;
          }
          const val = cursor.value as StoredClipRecord;
          list.push({
            key: val.key,
            byteSize: val.byteSize || val.blob?.size || 0,
            lastUsedAt: val.lastUsedAt || 0,
          });
          cursor.continue();
        };
        cursorReq.onerror = () => resolve(list);
      },
    );
    let totalBytes = records.reduce((sum, r) => sum + r.byteSize, 0);
    let count = records.length;
    if (count <= MAX_IDB_CLIPS && totalBytes <= MAX_IDB_CLIP_BYTES) return;

    const toDelete: string[] = [];
    for (const rec of records) {
      if (count <= MAX_IDB_CLIPS && totalBytes <= MAX_IDB_CLIP_BYTES) break;
      toDelete.push(rec.key);
      count -= 1;
      totalBytes -= rec.byteSize;
    }
    if (toDelete.length === 0) return;

    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      const store = tx.objectStore(STORE_CLIPS);
      for (const key of toDelete) store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore background trim failures
  }
}

export async function putCachedFilmClip(
  stageId: string,
  videoRef: string,
  clip: CachedFilmClip,
): Promise<void> {
  ensureReplacementObserver();
  if (!clip.blob || clip.blob.size === 0) return;
  const key = filmClipCacheKey(stageId, videoRef);
  setMemoryClip(key, videoRef, clip);

  const db = await openCacheDb();
  if (!db) return;
  try {
    const record: StoredClipRecord = {
      key,
      ref: videoRef,
      blob: clip.blob,
      mediaKind: clip.mediaKind,
      durationMs: clip.durationMs,
      byteSize: clip.blob.size,
      lastUsedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      tx.objectStore(STORE_CLIPS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    void trimIdbClips(db);
  } catch {
    // Ignore QuotaExceededError or private-browsing storage limits
  }
}

export async function invalidateFilmClipCacheByRef(ref: string): Promise<void> {
  if (!ref) return;
  for (const [key, entry] of memoryClips.entries()) {
    if (entry.ref === ref || key.endsWith(`::${ref}`) || entry.ref.includes(ref)) {
      memoryClips.delete(key);
    }
  }
  const db = await openCacheDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      const store = tx.objectStore(STORE_CLIPS);
      const cursorReq = store.index('ref').openCursor(IDBKeyRange.only(ref));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore IndexedDB invalidation errors
  }
}

export function peekCachedFilmBgm(
  stageId: string | undefined,
  title: string | undefined,
): CachedFilmBgm | null {
  const key = filmBgmCacheKey(stageId, title);
  const hit = memoryBgms.get(key);
  if (!hit || hit.blob.size === 0) return null;
  hit.lastUsedAt = Date.now();
  return { blob: hit.blob, title: hit.title, meanVolumeDb: hit.meanVolumeDb };
}

export async function getCachedFilmBgm(
  stageId: string | undefined,
  title: string | undefined,
): Promise<CachedFilmBgm | null> {
  const mem = peekCachedFilmBgm(stageId, title);
  if (mem) return mem;

  const key = filmBgmCacheKey(stageId, title);
  const db = await openCacheDb();
  if (!db) return null;
  try {
    const record = await new Promise<StoredBgmRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_BGM, 'readonly');
      const req = tx.objectStore(STORE_BGM).get(key);
      req.onsuccess = () => resolve(req.result as StoredBgmRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (!record?.blob || record.blob.size === 0) return null;
    const result: CachedFilmBgm = {
      blob: record.blob,
      title: record.title,
      meanVolumeDb: record.meanVolumeDb,
    };
    setMemoryBgm(key, result);
    return result;
  } catch {
    return null;
  }
}

export async function putCachedFilmBgm(
  stageId: string | undefined,
  title: string | undefined,
  bgm: CachedFilmBgm,
): Promise<void> {
  if (!bgm.blob || bgm.blob.size === 0) return;
  const key = filmBgmCacheKey(stageId, title);
  setMemoryBgm(key, bgm);

  const db = await openCacheDb();
  if (!db) return;
  try {
    const record: StoredBgmRecord = {
      key,
      blob: bgm.blob,
      title: bgm.title,
      meanVolumeDb: bgm.meanVolumeDb,
      byteSize: bgm.blob.size,
      lastUsedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_BGM, 'readwrite');
      tx.objectStore(STORE_BGM).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    // Trim excess BGM records if needed
    const allKeys = await new Promise<string[]>((resolve) => {
      const list: string[] = [];
      const tx = db.transaction(STORE_BGM, 'readonly');
      const cursorReq = tx.objectStore(STORE_BGM).index('lastUsedAt').openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve(list);
          return;
        }
        list.push((cursor.value as StoredBgmRecord).key);
        cursor.continue();
      };
      cursorReq.onerror = () => resolve(list);
    });
    if (allKeys.length > MAX_IDB_BGMS) {
      const toDrop = allKeys.slice(0, allKeys.length - MAX_IDB_BGMS);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_BGM, 'readwrite');
        const store = tx.objectStore(STORE_BGM);
        for (const k of toDrop) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    }
  } catch {
    // Ignore storage quota issues
  }
}

/** Test utility to reset in-memory cache state between unit tests. */
export function __resetFilmClipCacheForTesting(): void {
  memoryClips.clear();
  memoryBgms.clear();
  inFlightClipReads.clear();
}
