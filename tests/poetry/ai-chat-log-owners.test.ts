import { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { expect, it } from 'vitest';
import { listAiChatLogs, listAiChatLogOwners, recordAiChatLog } from '@/lib/server/ai-chat-logs';

it('filters by stable owner identity with matching statistics and empty-page totals', async () => {
  const db = new PGlite();
  const pool = {
    query: (sql: string, values?: unknown[]) =>
      values ? db.query(sql, values) : db.exec(sql).then(() => ({ rows: [] })),
  } as unknown as Pool;
  try {
    for (const [ownerId, status, latencyMs] of [
      ['user:one', 'ok', 100],
      ['user:one', 'error', 300],
      ['user:two', 'refused', 900],
      ['guest:one', 'ok', 700],
    ] as const) {
      await recordAiChatLog({
        pool,
        traceId: `${ownerId}-${status}`,
        agent: 'yunjian',
        agentLabel: '云间先生',
        ownerId,
        ownerName: '同名用户',
        userInput: '解释诗句',
        assistantOutput: status,
        evidence: [],
        status,
        latencyMs,
      });
    }
    const result = await listAiChatLogs(pool, { ownerId: 'user:one' });
    expect(result.items.map((item) => item.ownerId)).toEqual(['user:one', 'user:one']);
    expect(result.stats).toEqual({
      total: 2,
      okCount: 1,
      refusedCount: 0,
      errorCount: 1,
      avgLatencyMs: 200,
    });
    const emptyPage = await listAiChatLogs(pool, { ownerId: 'user:one', page: 3, pageSize: 1 });
    expect(emptyPage.items).toEqual([]);
    expect(emptyPage.total).toBe(2);
    const errors = await listAiChatLogs(pool, { ownerId: 'user:one', status: 'error' });
    expect(errors.stats.total).toBe(1);
    expect(errors.stats.errorCount).toBe(1);
    expect(errors.stats.avgLatencyMs).toBe(300);
  } finally {
    await db.close();
  }
}, 20_000);

it('puts every agent conversation into its owner directory without merging duplicate names or guests', async () => {
  const db = new PGlite();
  const pool = {
    query: (sql: string, values?: unknown[]) =>
      values ? db.query(sql, values) : db.exec(sql).then(() => ({ rows: [] })),
  } as unknown as Pool;
  try {
    for (const [ownerId, agent, ownerName] of [
      ['user:one', 'yunjian', '同名学子'],
      ['user:one', 'poet', '同名学子'],
      ['user:one', 'motuan', '同名学子'],
      ['user:two', 'poet', '同名学子'],
      ['guest:one', 'yunjian', '游客'],
      ['guest:two', 'motuan', '游客'],
      ['', 'yunjian', '游客'],
    ] as const) {
      await recordAiChatLog({
        pool,
        ownerId,
        ownerName,
        agent,
        agentLabel: agent,
        traceId: `${ownerId}-${agent}`,
        userInput: '学诗',
        assistantOutput: '诗句',
        evidence: [],
        status: 'ok',
        latencyMs: 100,
      });
    }
    const folders = await listAiChatLogOwners(pool);
    expect(folders.total).toBe(5);
    expect(folders.stats.total).toBe(7);
    const first = folders.items.find((item) => item.ownerId === 'user:one');
    expect(first?.logCount).toBe(3);
    expect(first?.agents.slice().sort()).toEqual(['motuan', 'poet', 'yunjian']);
    expect(folders.items.filter((item) => item.ownerName === '同名学子')).toHaveLength(2);
    const search = await listAiChatLogOwners(pool, { q: 'user:one' });
    expect(search.total).toBe(1);
    expect(search.items[0].logCount).toBe(3);
    expect(search.stats.total).toBe(3);
    const empty = await listAiChatLogOwners(pool, { page: 9, pageSize: 1 });
    expect(empty.items).toEqual([]);
    expect(empty.total).toBe(5);
    const unknown = await listAiChatLogs(pool, { unassigned: true });
    expect(unknown.total).toBe(1);
    expect(unknown.items[0].ownerId).toBe('');
  } finally {
    await db.close();
  }
});
