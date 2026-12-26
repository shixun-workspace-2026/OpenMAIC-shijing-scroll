import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import {
  POET_QUESTION_LIMIT,
  POET_THREAD_TURN_LIMIT,
  type PoetMessage,
} from '@/lib/poetry/poet-conversations';
import { getScrollPoet } from '@/lib/poetry/scroll-poets';
import { createAiTraceId, inferAiReplyStatus, recordAiChatLog } from '@/lib/server/ai-chat-logs';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { poetKnowledgeWithEvidence } from '@/lib/server/poet-knowledge';
import {
  appendPoetTurn,
  getPoetThreadStorage,
  listPoetThreads,
  readPoetThread,
} from '@/lib/server/poet-conversations';
import { resolveModel } from '@/lib/server/resolve-model';
import { POETRY_AGENT_BOUNDARIES } from '@/lib/server/poetry-agent-boundaries';

export const runtime = 'nodejs';
export const maxDuration = 60;

type Params = { params: Promise<{ slug: string }> };

const uuid = z.string().uuid();
const turnSchema = z.object({
  content: z.string().trim().min(1).max(POET_QUESTION_LIMIT),
  threadId: uuid.optional(),
});

function unavailable(headers: Headers) {
  return Response.json({ error: '暂时无法连接对话存储，请稍后重试。' }, { status: 503, headers });
}

function fail(headers: Headers, status: number, error: string) {
  return Response.json({ error }, { status, headers });
}

function modelUnavailable(headers: Headers) {
  return fail(headers, 503, '当前无法使用诗人对谈模型。你可以保留问题，先读诗人的作品。');
}

function resolvedModelLabel(resolved: { providerId?: string; modelId?: string }): string {
  if (resolved.providerId && resolved.modelId) return `${resolved.providerId}:${resolved.modelId}`;
  return resolved.modelId || resolved.providerId || '';
}

export async function GET(request: NextRequest, { params }: Params) {
  const { slug } = await params;
  if (!getScrollPoet(slug)) return Response.json({ error: '未找到这位诗人。' }, { status: 404 });
  return withRequestOwner(request, async ({ ownerId }, headers) => {
    headers.set('cache-control', 'no-store');
    const id = request.nextUrl.searchParams.get('thread');
    if (id !== null && !uuid.safeParse(id).success) {
      return fail(headers, 400, '对话编号格式不正确。');
    }
    try {
      const storage = await getPoetThreadStorage();
      const scope = { ownerId, slug };
      if (id === null) {
        return Response.json({ threads: await listPoetThreads(storage, scope) }, { headers });
      }
      const stored = await readPoetThread(storage, scope, id);
      if (!stored) return fail(headers, 404, '未找到这段对话。');
      return Response.json({ thread: stored.thread }, { headers });
    } catch {
      return unavailable(headers);
    }
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'poet-chat',
    max: 20,
    windowMs: 60_000,
    message: '对谈过于频繁，请稍候片刻再发送。',
  });
  if (limited) return limited;

  const { slug } = await params;
  const poet = getScrollPoet(slug);
  if (!poet) return Response.json({ error: '未找到这位诗人。' }, { status: 404 });
  return withRequestOwner(request, async ({ ownerId }, headers) => {
    headers.set('cache-control', 'no-store');
    const input = turnSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return fail(headers, 400, `请输入 1 至 ${POET_QUESTION_LIMIT} 字的问题。`);
    }
    const scope = { ownerId, slug };
    const { content, threadId } = input.data;
    let storage;
    let stored;
    try {
      storage = await getPoetThreadStorage();
      stored = threadId ? await readPoetThread(storage, scope, threadId) : null;
    } catch {
      return unavailable(headers);
    }
    if (threadId && !stored) return fail(headers, 404, '未找到这段对话。');
    const previous = stored?.thread.messages ?? [];
    if (previous.length >= POET_THREAD_TURN_LIMIT * 2) {
      return fail(headers, 409, '这段对话已达到长度上限，请开启新对话。');
    }

    let resolved;
    try {
      resolved = await resolveModel({ stage: 'chat-adapter' });
    } catch {
      return modelUnavailable(headers);
    }
    if (isProviderKeyRequired(resolved.providerId) && !resolved.apiKey) {
      return modelUnavailable(headers);
    }

    const traceId = createAiTraceId();
    const modelLabel = resolvedModelLabel(resolved);
    const startedAt = Date.now();
    const question: PoetMessage = { id: randomUUID(), role: 'user', content };
    const knowledge = await poetKnowledgeWithEvidence(storage.pool, poet, content);
    let text: string;
    try {
      const result = await callLLM(
        {
          model: resolved.model,
          system: [
            POETRY_AGENT_BOUNDARIES,
            `你扮演${poet.dynasty}文学人物${poet.name}的 AI 对谈角色。以下是本页核选的文本。`,
            `作品《${poet.work}》，诗句「${poet.verse}」。`,
            knowledge.promptText,
            '面向中小学生，用通俗中文回答。谈这首作品时结合上面的具体字句。不要杜撰原文、史料、出处或生平，无法确认时明确说明。',
            '可以第一人称演绎，但涉及历史事实或作者心理时，标明史实、文本解读和想象的区别。现代专业话题按职责边界引导，不假称知晓历史人物的真实想法。',
            '问题围绕诗词、文学与相关历史文化。内容须适龄，尊重隐私，不索取个人信息。按需使用简洁 Markdown。',
          ].join('\n'),
          messages: [...previous.slice(-12), question].map(({ role, content }) => ({
            role,
            content,
          })),
          maxOutputTokens: 720,
          maxRetries: 0,
          abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
        },
        'shijing-poet-chat',
        undefined,
        resolved.thinkingConfig ?? { mode: 'disabled', enabled: false },
        { serverManaged: resolved.serverManaged },
      );
      text = result.text.trim();
    } catch {
      void recordAiChatLog({
        traceId,
        agent: 'poet',
        agentLabel: `诗人对话 · ${poet.name}`,
        ownerId,
        userInput: content,
        assistantOutput: '模型暂未给出回复。',
        evidence: knowledge.evidence,
        model: modelLabel,
        status: 'error',
        latencyMs: Date.now() - startedAt,
        pool: storage.pool,
      });
      return fail(headers, 502, '模型暂未给出回复，请稍后重试。');
    }
    if (!text) return fail(headers, 502, '模型返回了空白回复，请稍后重试。');
    if (request.signal.aborted) return fail(headers, 408, '本次请求已中断。');

    const latencyMs = Date.now() - startedAt;
    void recordAiChatLog({
      traceId,
      agent: 'poet',
      agentLabel: `诗人对话 · ${poet.name}`,
      ownerId,
      userInput: content,
      assistantOutput: text,
      evidence: knowledge.evidence,
      model: modelLabel,
      status: inferAiReplyStatus('poet', text),
      latencyMs,
      pool: storage.pool,
    });

    try {
      const thread = await appendPoetTurn(storage, scope, stored, question, {
        id: randomUUID(),
        role: 'assistant',
        content: text,
        traceId,
        evidence: knowledge.evidence,
        model: modelLabel,
      });
      if (!thread) {
        return fail(headers, 409, '对话已在其他窗口更新，请重新打开该会话后发送。');
      }
      return Response.json({ thread }, { headers });
    } catch {
      return unavailable(headers);
    }
  });
}
