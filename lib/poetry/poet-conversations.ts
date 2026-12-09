import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';

export interface PoetMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traceId?: string;
  evidence?: AiChatEvidenceItem[];
  model?: string;
}

export interface PoetThreadSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface PoetThread extends PoetThreadSummary {
  messages: PoetMessage[];
}

export const POET_QUESTION_LIMIT = 1200;
export const POET_THREAD_TURN_LIMIT = 100;
