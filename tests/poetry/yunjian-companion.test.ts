import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import {
  resolveYunjianVideoState,
  YUNJIAN_AVATAR,
  YUNJIAN_QUICK_PROMPTS,
  YUNJIAN_VIDEOS,
} from '@/lib/poetry/yunjian';

vi.mock('@/lib/server/resolve-model', () => ({
  resolveModelFromRequest: vi.fn(),
}));
vi.mock('@/lib/ai/llm', () => ({
  callLLM: vi.fn(),
}));

import { callLLM } from '@/lib/ai/llm';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { answerYunjianChat } from '@/lib/server/yunjian-chat';

describe('Yunjian 24fps living-painting video state machine and assets', () => {
  it('resolves video states with expected priority', () => {
    expect(resolveYunjianVideoState({ panelOpen: false, pending: false, isLecturing: false })).toBe(
      'idle',
    );
    expect(resolveYunjianVideoState({ panelOpen: false, pending: false, isLecturing: true })).toBe(
      'lecturing',
    );
    expect(resolveYunjianVideoState({ panelOpen: true, pending: false, isLecturing: true })).toBe(
      'idle',
    );
    expect(resolveYunjianVideoState({ panelOpen: true, pending: true, isLecturing: true })).toBe(
      'annotating',
    );
  });

  it('ships all 3 Wan 24fps MP4 video loops, posters, and circular avatar', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    expect(fs.existsSync(path.join(publicDir, YUNJIAN_AVATAR.replace(/^\//, '')))).toBe(true);
    for (const item of Object.values(YUNJIAN_VIDEOS)) {
      const videoPath = path.join(publicDir, item.src.replace(/^\//, ''));
      const posterPath = path.join(publicDir, item.poster.replace(/^\//, ''));
      expect(fs.existsSync(videoPath), `Missing video: ${item.src}`).toBe(true);
      expect(fs.statSync(videoPath).size).toBeGreaterThan(20_000);
      expect(fs.existsSync(posterPath), `Missing poster: ${item.poster}`).toBe(true);
    }
    expect(YUNJIAN_QUICK_PROMPTS.length).toBeGreaterThanOrEqual(3);
  });
});

describe('answerYunjianChat', () => {
  it('rejects empty or non-user trailing messages with 400', async () => {
    const req = { signal: new AbortController().signal } as unknown as NextRequest;
    const res = await answerYunjianChat(req, { context: '', messages: [] });
    expect(res.status).toBe(400);
  });

  it('returns trimmed assistant text when model succeeds', async () => {
    vi.mocked(resolveModelFromRequest).mockResolvedValueOnce({
      model: {} as never,
      modelInfo: {} as never,
      modelString: 'deepseek/deepseek-chat',
      providerId: 'deepseek',
      modelId: 'deepseek-chat',
      apiKey: 'test-key',
      serverManaged: true,
    });
    vi.mocked(callLLM).mockResolvedValueOnce({
      text: '  “夜来风雨声”由听觉写春夜微雨，引出下一句的惜花之情。 ',
    } as never);

    const req = { signal: new AbortController().signal } as unknown as NextRequest;
    const res = await answerYunjianChat(req, {
      context: '春晓：夜来风雨声，花落知多少。',
      messages: [{ role: 'user', content: '这句有什么意象？' }],
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.text).toBe('“夜来风雨声”由听觉写春夜微雨，引出下一句的惜花之情。');
  });
});
