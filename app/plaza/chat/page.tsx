import type { Metadata } from 'next';
import { ChatRoom } from './chat-room';

export const metadata: Metadata = { title: '诗友雅集 · 诗境' };
export default function PlazaChatPage() { return <ChatRoom />; }
