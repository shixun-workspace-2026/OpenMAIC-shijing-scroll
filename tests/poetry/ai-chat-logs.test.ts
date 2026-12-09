import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import {
  createAiTraceId,
  inferAiReplyStatus,
  listAiChatLogs,
  recordAiChatLog,
} from '@/lib/server/ai-chat-logs';

describe('AI chat observability logs', () => {
  it('generates compact trace IDs and classifies normal vs boundary-refusal replies', () => {
    const id = createAiTraceId();
    expect(id).toMatch(/^[a-f0-9]{12}$/);

    expect(inferAiReplyStatus('yunjian', '这句以落木和长江起兴，气象苍茫。')).toBe('ok');
    expect(
      inferAiReplyStatus('motuan', '这个问题涉及课堂精讲，建议点击「请先生讲解」交给云间先生。'),
    ).toBe('refused');
    expect(
      inferAiReplyStatus(
        'motuan',
        '孟浩然与李白是惺惺相惜的诗友。李白有《赠孟浩然》开篇即称“吾爱孟夫子，风流天下闻”，可见仰慕之情。若想细究二人交游的典故与生平，可点击「请先生讲解」，让云间先生结合注本为你梳理得更清楚。',
      ),
    ).toBe('ok');
    expect(
      inferAiReplyStatus('poet', '原诗中并未提及泰山，此点无从考证，不能替古人杜撰。'),
    ).toBe('refused');
    expect(
      inferAiReplyStatus(
        'poet',
        '好，这首《将进酒》也是我常被读到的作品。1. 题目的意思：“将进酒”是乐府旧题，“将”是“请”的意思，借饮酒抒写胸中气概。2. 开头的气势：用黄河之水天上来和朝如青丝暮成雪形成强烈对照，把时光流逝与人生豪情推到极致。3. 史实与想象：诗中“三百杯”“千金散尽”是文学夸张；具体某次和谁喝酒、当时心境如何，现有资料无法确认，不能编。',
      ),
    ).toBe('ok');
    expect(inferAiReplyStatus('yunjian', '')).toBe('error');
  });

  it('records structured evidence and queries logs with escaped wildcard search', async () => {
    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(*) OVER()')) {
        return {
          rows: [
            {
              id: 'log-1',
              trace_id: 'abc123def456',
              agent: 'poet',
              agent_label: '诗人对话 · 李白',
              owner_id: 'user:u1',
              owner_name: 'qwer (@qwer)',
              user_input: '请讲讲望庐山瀑布',
              assistant_output: '飞流直下三千尺……',
              evidence: [
                {
                  source: 'PostgreSQL 诗库检索 (poetry_library)',
                  title: '李白《望庐山瀑布》',
                  snippet: '日照香炉生紫烟',
                },
              ],
              model: 'deepseek:deepseek-chat',
              status: 'ok',
              latency_ms: 820,
              created_at: new Date('2026-12-07T03:00:00Z'),
              total_count: 1,
            },
          ],
        };
      }
      if (sql.includes('AVG(latency_ms)')) {
        return {
          rows: [{ total: 1, ok_count: 1, refused_count: 0, error_count: 0, avg_latency_ms: 820 }],
        };
      }
      return { rows: [] };
    });
    const fakePool = { query } as unknown as Pool;

    await recordAiChatLog({
      traceId: 'abc123def456',
      agent: 'poet',
      agentLabel: '诗人对话 · 李白',
      ownerId: 'user:u1',
      ownerName: 'qwer (@qwer)',
      userInput: '请讲讲望庐山瀑布',
      assistantOutput: '飞流直下三千尺……',
      evidence: [
        {
          source: 'PostgreSQL 诗库检索 (poetry_library)',
          title: '李白《望庐山瀑布》',
          snippet: '日照香炉生紫烟',
        },
      ],
      model: 'deepseek:deepseek-chat',
      status: 'ok',
      latencyMs: 820,
      pool: fakePool,
    });

    const insertCall = query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO shijing_ai_chat_logs'),
    );
    expect(insertCall).toBeDefined();
    expect(insertCall?.[1]?.[1]).toBe('abc123def456');

    const result = await listAiChatLogs(fakePool, { agent: 'poet', q: '100%_test' });
    expect(result.total).toBe(1);
    expect(result.items[0].evidence[0].source).toContain('poetry_library');
    expect(result.stats.avgLatencyMs).toBe(820);

    const selectCall = query.mock.calls.find(([sql]) => String(sql).includes('COUNT(*) OVER()'));
    expect(selectCall?.[1]?.[2]).toBe('%100\\%\\_test%');
  });
});
