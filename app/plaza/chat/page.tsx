import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChatRoom } from './chat-room';

export const metadata: Metadata = { title: '诗友雅集 · 诗境' };
export default function PlazaChatPage() {
  return (
    <Suspense fallback={<main role="status">正在打开会话…</main>}>
      <ChatRoom />
    </Suspense>
  );
}
