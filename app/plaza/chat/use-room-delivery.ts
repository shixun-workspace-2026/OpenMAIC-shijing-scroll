'use client';

import { useCallback, useRef, useState } from 'react';
import { socialPost } from './social-client';

type Letter = { text: string; clientId: string; error?: string };
type Box = { draft: string; pending?: Letter };
const empty: Box = { draft: '' };

// Text stays only in this tab's session storage. A different user or recipient never
// inherits it. A pending delivery is never replayed without an explicit retry.
function restore(id: string): Map<string | null, Box> {
  const boxes = new Map<string | null, Box>();
  try {
    const saved = JSON.parse(sessionStorage.getItem('shijing.letters.v1.' + id) ?? '[]');
    for (const [room, value] of saved) {
      if (room !== null && typeof room !== 'string') continue;
      if (typeof value?.draft !== 'string' || value.draft.length > 1000) continue;
      const pending = value.pending;
      boxes.set(room, {
        draft: value.draft,
        ...(typeof pending?.text === 'string' && typeof pending.clientId === 'string'
          ? { pending: { ...pending, error: '上次送达状态未确认，请检查记录或重试。' } }
          : {}),
      });
    }
  } catch {
    /* Storage is optional in private browsing. */
  }
  return boxes;
}

// Browsers restrict randomUUID to secure contexts. A local LAN preview can
// still post text using cryptographic random values; never fall back to Math.random.
function deliveryId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export function useRoomDelivery(id: string, room: string | null, refresh: () => Promise<void>) {
  const [boxes, setBoxes] = useState(() => restore(id));
  const latest = useRef(boxes);
  const save = useCallback(
    (key: string | null, patch: Partial<Box>) => {
      const next = new Map(latest.current);
      const value = { ...empty, ...next.get(key), ...patch };
      if (value.pending || value.draft) next.set(key, value);
      else next.delete(key);
      latest.current = next;
      setBoxes(next);
      try {
        sessionStorage.setItem('shijing.letters.v1.' + id, JSON.stringify(Array.from(next)));
      } catch {
        /* Continue in memory when storage is unavailable. */
      }
    },
    [id],
  );

  const insert = useCallback(
    (key: string | null, text: string, append: boolean) => {
      const current = latest.current.get(key)?.draft ?? '';
      if (current.includes(text)) return true;
      const next = current ? current + '\n' + text : text;
      if ((current && !append) || next.length > 1000) return false;
      save(key, { draft: next });
      return true;
    },
    [save],
  );

  async function dispatch(target: string | null, letter: Letter) {
    try {
      await socialPost({
        action: 'message',
        target,
        text: letter.text,
        clientId: letter.clientId,
        senderId: id,
      });
      if (latest.current.get(target)?.pending?.clientId === letter.clientId)
        save(target, { pending: undefined });
      await refresh();
    } catch (e) {
      if (latest.current.get(target)?.pending?.clientId !== letter.clientId) return;
      save(target, {
        pending: { ...letter, error: e instanceof Error ? e.message : '消息暂时未送达。' },
      });
    }
  }

  function send(overrideText?: string, clearDraft = !overrideText) {
    const current = latest.current.get(room) ?? empty;
    const text = (overrideText ?? current.draft).trim();
    if (!text || current.pending || text.length > 1000) return false;
    const pending = { text, clientId: deliveryId() };
    save(room, { pending, ...(clearDraft ? { draft: '' } : {}) });
    void dispatch(room, pending);
    return true;
  }
  function retry() {
    const letter = latest.current.get(room)?.pending;
    if (!letter?.error) return;
    const pending = { ...letter, error: undefined };
    save(room, { pending });
    void dispatch(room, pending);
  }
  return {
    boxes,
    ...(boxes.get(room) ?? empty),
    send,
    retry,
    insert,
    setDraft: (draft: string) => save(room, { draft }),
    dismiss: () => save(room, { pending: undefined }),
  };
}
