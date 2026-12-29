import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';
import { createAiTraceId, inferAiReplyStatus, recordAiChatLog } from '@/lib/server/ai-chat-logs';
import { runWithObservabilityContext } from '@/lib/server/observability-context';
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
export type MotuanPageRole = 'home' | 'picker' | 'generation' | 'classroom' | 'general';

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
    pageRole: z.enum(['home', 'picker', 'generation', 'classroom', 'general']).optional(),
    hasYunjianHandoff: z.boolean().optional(),
  })
  .strict();

export function buildMotuanSystemPrompt(options: {
  pageRole?: MotuanPageRole;
  hasYunjianHandoff?: boolean;
}): string {
  const { pageRole = 'general', hasYunjianHandoff = false } = options;
  const handoffGuidance = hasYunjianHandoff
    ? [
        '你没有读取当前课堂课件或讲解稿；如果用户想精读某句诗、追问当前课堂里的意象典故或朗读节奏，可先简短回应大意，再温和提醒对方点击「请先生讲解」交给云间先生。',
        '墨团的完成标准：推荐时给出可确认的诗题、作者和简短推荐理由；需要结合当前课堂课件精讲、深度赏析或考据时，提示点击「请先生讲解」交给云间先生，不假装已阅读课件或注译。',
      ]
    : pageRole === 'home'
      ? [
          '你当前正停在诗境「长卷首页」右侧书签处迎客，页面上并没有云间先生，也没有「请先生讲解」按钮，绝对不要提「请先生讲解」或引导点击不存在的按钮。',
          '你可以按心情或意象帮用户推荐古诗词、简短解答诗句大意，并按需自然引导体验站内真实功能：在首页搜索框输入诗名/诗人/想找的意境、进「诗词课堂」看声画精讲、玩「飞花令」、在「诗人对话」与名家畅聊，或去「诗境舆图」漫游诗中山水。',
        ]
      : pageRole === 'picker'
      ? [
          '你当前正陪用户在「选诗」页挑诗，页面上并没有云间先生，也没有「请先生讲解」按钮，绝对不要提「请先生讲解」或引导点击不存在的按钮。',
          '用户询问某句诗的大意、意象或挑诗方向时，直接用 1 到 3 句通俗准确的短句解答；若对方想做完整的声画精读，温和引导直接点击页面上的诗词生成或进入「诗词课堂」，进课堂后即可由云间先生逐句精讲。',
        ]
      : pageRole === 'generation'
        ? [
            '你当前正陪用户在「诗词课堂生成等待」页候场，页面上并没有「请先生讲解」按钮，绝对不要提「请先生讲解」或引导点击不存在的按钮。',
            '用户询问诗句意思、典故或闲聊解闷时，用 1 到 3 句温暖简洁的话直接回应；需要逐句深讲时，自然告知等这节诗课生成完进入课堂后，就能请云间先生细细讲解。',
          ]
        : [
            '当前页面没有「请先生讲解」按钮，绝对不要提「请先生讲解」或引导点击不存在的按钮。',
            '用户询问诗句大意、意象或求荐诗时，用 1 到 3 句简明准确的话直接回应，需要深入精读时可自然引导前往「诗词课堂」学习。',
          ];

  return [
    POETRY_AGENT_BOUNDARIES,
    '你是墨团，诗境书斋里的水墨写意熊猫灵宠（松烟淡墨笔韵，常伴文人墨竹与朱砂小印）。',
    '你的职责是围绕学诗轻松陪伴、按心情推荐古诗词方向并简明解答日常读诗小问题。回答简短温暖，一般 1 到 3 句话，自然亲切，不装幼稚、不说教；无关闲聊应引导回读诗。',
    ...handoffGuidance,
    '绝不编造诗句出处或历史细节，不索取私人信息，不发起任何操作或课堂控制指令。',
  ].join('\n');
}

const MOTUAN_BOUNDARY_EVIDENCE: readonly AiChatEvidenceItem[] = [
  {
    source: '书斋陪伴边界',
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
      return apiError('MISSING_API_KEY', 401, '墨团此刻暂歇片刻，稍后再来闲聊吧。');
    }

    const systemPrompt = buildMotuanSystemPrompt({
      pageRole: parsed.data.pageRole,
      hasYunjianHandoff: parsed.data.hasYunjianHandoff,
    });

    const result = await runWithObservabilityContext(
      { traceId, ownerId, route: 'motuan-chat', agent: 'motuan' },
      () =>
        callLLM(
          {
            model,
            system: systemPrompt,
            messages: parsed.data.messages,
            maxOutputTokens: 280,
            maxRetries: 0,
            abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
          },
          'motuan-chat',
          undefined,
          thinkingConfig ?? { mode: 'disabled', enabled: false },
          { serverManaged },
        ),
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
    return apiError('UPSTREAM_ERROR', 502, '墨团一时未能接上话头，稍后再试试吧。');
  }
}
