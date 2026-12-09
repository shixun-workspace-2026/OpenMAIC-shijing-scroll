import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';
import { createAiTraceId, inferAiReplyStatus, recordAiChatLog } from '@/lib/server/ai-chat-logs';
import { apiError, apiSuccess } from '@/lib/server/api-response';
import { resolveRequestOwner } from '@/lib/server/identity/resolve';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { POETRY_AGENT_BOUNDARIES } from './poetry-agent-boundaries';

const log = createLogger('Motuan Chat');

/**
 * Intentionally accepts ONLY light-chat messages — never classroom slides,
 * scripts, or stage context — so Motuan stays strictly isolated from teaching
 * records and leaves in-depth poem analysis to Master Yunjian.
 */
const requestSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().trim().min(1).max(1200),
        }),
      )
      .min(1)
      .max(11),
  })
  .strict();

const MOTUAN_PERSONA = [
  POETRY_AGENT_BOUNDARIES,
  '你是墨团，诗境书斋里的水墨熊猫小灵宠（头顶竹叶、背着小线装书、常伴纸鹤与朱红小印）。',
  '你的职责是围绕学诗轻松陪伴、按心情推荐古诗词方向。回答简短温暖，一般 1 到 3 句话，自然亲切，不装幼稚、不说教；无关闲聊应引导回读诗。',
  '你没有读取当前课堂课件或讲解稿；如果用户想精读某句诗、追问当前课堂里的意象典故或朗读节奏，温和提醒对方点击「请先生讲解」交给云间先生。',
  '绝不编造诗句出处或历史细节，不索取私人信息，不发起任何操作或课堂控制指令。',
  '墨团的完成标准：推荐时给出可确认的诗题、作者和简短推荐理由；解释诗句、分析意象、查询典故生平三类精读任务均提示点击「请先生讲解」，由云间先生按上述标准完成，不假装已阅读课件或注译。',
].join('\n');

const MOTUAN_BOUNDARY_EVIDENCE: readonly AiChatEvidenceItem[] = [
  {
    source: '角色权限隔离 (Zod .strict())',
    title: '墨团轻陪伴边界',
    snippet: '未读取任何课堂课件或用户隐私数据；涉及诗句精讲将引导转交云间先生。',
  },
];

export async function answerMotuanChat(req: NextRequest, input: unknown) {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success || parsed.data.messages.at(-1)?.role !== 'user') {
    return apiError('INVALID_REQUEST', 400, '先和墨团说一句吧。');
  }

  const latest = parsed.data.messages[parsed.data.messages.length - 1];
  const traceId = createAiTraceId();
  const startedAt = Date.now();
  const ownerId = await resolveRequestOwner(req)
    .then((res) => (res.ok ? res.principal.ownerId : ''))
    .catch(() => '');

  let modelLabel = '';
  try {
    const { model, providerId, modelId, apiKey, thinkingConfig, serverManaged } =
      await resolveModelFromRequest(req, input, 'chat-adapter');
    modelLabel = providerId && modelId ? `${providerId}:${modelId}` : modelId || providerId || '';
    if (isProviderKeyRequired(providerId) && !apiKey) {
      return apiError('MISSING_API_KEY', 401, '请先在设置中配置语言模型。');
    }

    const result = await callLLM(
      {
        model,
        system: MOTUAN_PERSONA,
        messages: parsed.data.messages,
        maxOutputTokens: 280,
        maxRetries: 0,
        abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
      },
      'motuan-chat',
      undefined,
      thinkingConfig ?? { mode: 'disabled', enabled: false },
      { serverManaged },
    );

    const text = result.text.trim();
    const latencyMs = Date.now() - startedAt;
    if (text) {
      void recordAiChatLog({
        traceId,
        agent: 'motuan',
        agentLabel: '墨团',
        ownerId,
        userInput: latest.content,
        assistantOutput: text,
        evidence: MOTUAN_BOUNDARY_EVIDENCE,
        model: modelLabel,
        status: inferAiReplyStatus('motuan', text),
        latencyMs,
      });
      return apiSuccess({ text, traceId, evidence: MOTUAN_BOUNDARY_EVIDENCE, model: modelLabel });
    }
    void recordAiChatLog({
      traceId,
      agent: 'motuan',
      agentLabel: '墨团',
      ownerId,
      userInput: latest.content,
      assistantOutput: '模型返回空白响应。',
      evidence: MOTUAN_BOUNDARY_EVIDENCE,
      model: modelLabel,
      status: 'error',
      latencyMs,
    });
    return apiError('UPSTREAM_ERROR', 502, '墨团一时词穷，稍后再试试吧。');
  } catch (error) {
    log.warn('Model request failed', error instanceof Error ? error.name : 'UnknownError');
    void recordAiChatLog({
      traceId,
      agent: 'motuan',
      agentLabel: '墨团',
      ownerId,
      userInput: latest.content,
      assistantOutput: error instanceof Error ? error.name : 'UnknownError',
      evidence: MOTUAN_BOUNDARY_EVIDENCE,
      model: modelLabel,
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    return apiError('UPSTREAM_ERROR', 502, '墨团暂时没连上模型，稍后再试。');
  }
}
