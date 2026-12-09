import type { StatelessChatRequest, StatelessEvent } from '@/lib/types/chat';
import { createAiTraceId, inferAiReplyStatus, recordAiChatLog } from './ai-chat-logs';

/** Collect only classroom speech, never director thoughts or tool arguments. */
export function createClassroomAiChatLog(
  body: StatelessChatRequest,
  ownerId: string,
  model: string,
) {
  const startedAt = Date.now();
  const traceId = createAiTraceId();
  const messages = new Map<string, { name: string; text: string }>();
  let currentMessageId = '';
  let remaining = 8000;
  let finished = false;
  let failed = false;
  let recorded = false;

  return {
    observe(event: StatelessEvent) {
      if (event.type === 'agent_start') {
        currentMessageId = event.data.messageId;
        if (messages.size < 100 && !messages.has(currentMessageId)) {
          messages.set(currentMessageId, { name: event.data.agentName.slice(0, 80), text: '' });
        }
      } else if (event.type === 'text_delta' && remaining > 0) {
        const message = messages.get(event.data.messageId ?? currentMessageId);
        if (message) {
          const delta = event.data.content.slice(0, remaining);
          message.text += delta;
          remaining -= delta.length;
        }
      } else if (event.type === 'error') {
        failed = true;
      } else if (event.type === 'done') {
        finished = true;
        failed ||= event.data.teachingAgentFailedOrEmpty === true;
      }
    },
    async save(interrupted: boolean) {
      if (recorded) return;
      recorded = true;
      const latestQuestion = [...body.messages].reverse().find((message) => message.role === 'user');
      const question = latestQuestion?.parts
        ?.filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join('\n')
        .trim();
      const replies = [...messages.values()].filter((message) => message.text.trim());
      const output = replies
        .map((message) => (replies.length > 1 ? `${message.name}：\n${message.text}` : message.text))
        .join('\n\n');
      const incomplete = interrupted && !finished;
      await recordAiChatLog({
        traceId,
        agent: 'classroom',
        agentLabel: body.config.sessionType === 'discussion' ? '课堂讨论' : '课堂问答',
        ownerId,
        stageId: typeof body.storeState.stage?.id === 'string' ? body.storeState.stage.id : '',
        stageTitle: typeof body.storeState.stage?.name === 'string' ? body.storeState.stage.name : '',
        sessionType: body.config.sessionType === 'discussion' ? 'discussion' : 'qa',
        userInput:
          body.config.sessionType === 'discussion' && body.config.discussionTopic
            ? body.config.discussionTopic
            : question || '课堂讨论（教师发起）',
        assistantOutput: output || (incomplete ? '本轮问答已中断，未收到回答。' : '本轮未生成可显示的回答。'),
        // Request-side course context is not verified retrieval evidence.
        evidence: [],
        model,
        status: failed || incomplete || !output ? 'error' : inferAiReplyStatus('classroom', output),
        latencyMs: Date.now() - startedAt,
      });
    },
  };
}
