import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type {
  AiChatAgent,
  AiChatEvidenceItem,
  AiChatLogListResult,
  AiChatLogOwnerListResult,
  AiChatLogStatus,
} from '@/lib/poetry/ai-chat-logs';

const ensuredPools = new WeakSet<Pool>();

export async function ensureAiChatLogsSchema(pool: Pool): Promise<void> {
  if (ensuredPools.has(pool)) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shijing_ai_chat_logs (
      id               TEXT PRIMARY KEY,
      trace_id         TEXT NOT NULL,
      agent            TEXT NOT NULL,
      agent_label      TEXT NOT NULL,
      owner_id         TEXT NOT NULL DEFAULT '',
      owner_name       TEXT NOT NULL DEFAULT '游客',
      user_input       TEXT NOT NULL,
      assistant_output TEXT NOT NULL DEFAULT '',
      evidence         JSONB NOT NULL DEFAULT '[]'::jsonb,
      model            TEXT NOT NULL DEFAULT '',
      status           TEXT NOT NULL DEFAULT 'ok',
      latency_ms       INTEGER NOT NULL DEFAULT 0,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS shijing_ai_chat_logs_created_idx
      ON shijing_ai_chat_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS shijing_ai_chat_logs_agent_idx
      ON shijing_ai_chat_logs (agent, created_at DESC);
    CREATE INDEX IF NOT EXISTS shijing_ai_chat_logs_trace_idx
      ON shijing_ai_chat_logs (trace_id);
    CREATE INDEX IF NOT EXISTS shijing_ai_chat_logs_owner_idx
      ON shijing_ai_chat_logs (owner_id, created_at DESC);
    ALTER TABLE shijing_ai_chat_logs ADD COLUMN IF NOT EXISTS stage_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE shijing_ai_chat_logs ADD COLUMN IF NOT EXISTS stage_title TEXT NOT NULL DEFAULT '';
    ALTER TABLE shijing_ai_chat_logs ADD COLUMN IF NOT EXISTS session_type TEXT NOT NULL DEFAULT '';
  `);
  ensuredPools.add(pool);
}

export function createAiTraceId(): string {
  return randomUUID().replace(/-/g, '').slice(0, 12);
}

const HARD_BOUNDARY_RE =
  /(?:没有读取|无法读取|不读取).*(?:课件|隐私|账号|后台)|超出.*(?:职责|范围)|(?:无法|不能)提供.*(?:隐私|答案|功能)|恕难(?:回答|提供|满足)/;
const MOTUAN_HANDOFF_RE = /请先生讲解|云间先生/;
const MOTUAN_REFUSAL_BODY_RE = /涉及.*精讲|不负责|超出|无法.*(?:回答|讲解|解答)|建议.*交给|交给云间/;
const FACTUAL_REFUSAL_RE = /无法确认|没有记载|并未提及|无从考证|资料中未|查无此/;

/**
 * Heuristic check for explicit boundary refusals or pure hand-offs in assistant replies
 * (e.g., Motuan redirecting to Master Yunjian without answering, or refusing unverified facts).
 * Substantive answers that merely append a trailing CTA or scholarly caveat stay `ok`.
 */
export function inferAiReplyStatus(agent: AiChatAgent, output: string): AiChatLogStatus {
  const text = output.trim();
  if (!text) return 'error';

  if (HARD_BOUNDARY_RE.test(text)) {
    return 'refused';
  }

  if (agent === 'motuan' && MOTUAN_HANDOFF_RE.test(text)) {
    const withoutTrailingCta = text
      .replace(
        /[。！？\n]*\s*(?:若想|如果想|想要|如需|若要|想进一步|不妨)[^。！？\n]*(?:请先生讲解|云间先生)[^。！？\n]*[。！？]?$/,
        '',
      )
      .trim();
    if (withoutTrailingCta.length < 35 || MOTUAN_REFUSAL_BODY_RE.test(withoutTrailingCta)) {
      return 'refused';
    }
  }

  if (FACTUAL_REFUSAL_RE.test(text)) {
    const lead = text.slice(0, 60);
    if (text.length <= 120 || FACTUAL_REFUSAL_RE.test(lead)) {
      return 'refused';
    }
  }

  return 'ok';
}

async function resolveOwnerDisplayName(pool: Pool, ownerId: string): Promise<string> {
  const clean = ownerId.trim();
  if (!clean) return '游客';
  const match = clean.match(/^(?:owner:)?user:(.+)$/);
  if (!match) return clean.startsWith('guest:') || clean.startsWith('anon:') ? '游客' : clean;
  try {
    const res = await pool.query<{ display_name: string; username: string }>(
      'SELECT display_name, username FROM shijing_users WHERE id = $1 LIMIT 1',
      [match[1]],
    );
    const row = res.rows[0];
    if (row) return row.display_name ? `${row.display_name} (@${row.username})` : row.username;
  } catch {
    // shijing_users may not exist in isolated test DBs
  }
  return clean;
}

export interface RecordAiChatLogInput {
  readonly stageId?: string;
  readonly stageTitle?: string;
  readonly sessionType?: string;
  readonly traceId: string;
  readonly agent: AiChatAgent;
  readonly agentLabel: string;
  readonly ownerId?: string;
  readonly ownerName?: string;
  readonly userInput: string;
  readonly assistantOutput: string;
  readonly evidence: readonly AiChatEvidenceItem[];
  readonly model?: string;
  readonly status: AiChatLogStatus;
  readonly latencyMs: number;
  readonly pool?: Pool;
}

export async function recordAiChatLog(input: RecordAiChatLogInput): Promise<void> {
  try {
    let pool = input.pool;
    if (!pool) {
      const databaseUrl = process.env.DATABASE_URL?.trim();
      if (!databaseUrl) return;
      const provider = await getServerPersistenceProvider(databaseUrl);
      pool = provider.pool;
    }
    await ensureAiChatLogsSchema(pool);
    const ownerId = (input.ownerId ?? '').slice(0, 160);
    const ownerName = (
      input.ownerName?.trim() || (await resolveOwnerDisplayName(pool, ownerId))
    ).slice(0, 120);

    await pool.query(
      `INSERT INTO shijing_ai_chat_logs
        (id, trace_id, agent, agent_label, owner_id, owner_name, user_input, assistant_output, evidence, model, status, latency_ms, stage_id, stage_title, session_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15)`,
      [
        randomUUID(),
        input.traceId.slice(0, 64),
        input.agent,
        input.agentLabel.slice(0, 80),
        ownerId,
        ownerName,
        input.userInput.slice(0, 4000),
        input.assistantOutput.slice(0, 8000),
        JSON.stringify(
          input.evidence.slice(0, 8).map((item) => ({
            source: item.source.slice(0, 120),
            title: item.title.slice(0, 160),
            snippet: item.snippet.slice(0, 1200),
          })),
        ),
        (input.model ?? '').slice(0, 120),
        input.status,
        Math.max(0, Math.round(input.latencyMs)),
        (input.stageId ?? '').slice(0, 160),
        (input.stageTitle ?? '').slice(0, 240),
        (input.sessionType ?? '').slice(0, 40),
      ],
    );
  } catch {
    // Observability logging must never break primary Q&A delivery.
  }
}

interface LogRow {
  stage_id: string;
  stage_title: string;
  session_type: string;
  id: string;
  trace_id: string;
  agent: AiChatAgent;
  agent_label: string;
  owner_id: string;
  owner_name: string;
  user_input: string;
  assistant_output: string;
  evidence: AiChatEvidenceItem[] | null;
  model: string;
  status: AiChatLogStatus;
  latency_ms: number;
  created_at: Date | string;
}

export async function listAiChatLogs(
  pool: Pool,
  options: {
    agent?: AiChatAgent | '';
    status?: AiChatLogStatus | '';
    q?: string;
    ownerId?: string;
    unassigned?: boolean;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<AiChatLogListResult> {
  await ensureAiChatLogsSchema(pool);
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.floor(options.pageSize ?? 20)));
  const agent = options.agent ?? '';
  const status = options.status ?? '';
  const ownerId = (options.ownerId ?? '').trim();
  const rawQuery = (options.q ?? '').trim();
  const escapedQuery = rawQuery.replace(/[\\%_]/g, '\\$&');
  const pattern = escapedQuery ? `%${escapedQuery}%` : '';

  const whereClause = `
    WHERE ($1 = '' OR agent = $1)
      AND ($2 = '' OR status = $2)
      AND ($3 = '' OR trace_id ILIKE $3 ESCAPE '\\'
        OR user_input ILIKE $3 ESCAPE '\\'
        OR assistant_output ILIKE $3 ESCAPE '\\'
        OR agent_label ILIKE $3 ESCAPE '\\'
        OR stage_title ILIKE $3 ESCAPE '\\'
        OR owner_name ILIKE $3 ESCAPE '\\'
        OR owner_id ILIKE $3 ESCAPE '\\')
      AND (CASE WHEN $5::boolean THEN owner_id = '' ELSE ($4 = '' OR owner_id = $4) END)
  `;

  const [rowsResult, statsResult] = await Promise.all([
    pool.query<LogRow & { total_count: number }>(
      `SELECT id, trace_id, agent, agent_label, owner_id, owner_name,
              user_input, assistant_output, evidence, model, status, latency_ms, created_at,
              stage_id, stage_title, session_type,
              COUNT(*) OVER()::int AS total_count
       FROM shijing_ai_chat_logs
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $6 OFFSET $7`,
      [
        agent,
        status,
        pattern,
        ownerId,
        options.unassigned ?? false,
        pageSize,
        (page - 1) * pageSize,
      ],
    ),
    pool.query<{
      total: number;
      ok_count: number;
      refused_count: number;
      error_count: number;
      avg_latency_ms: number;
    }>(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'ok')::int AS ok_count,
              COUNT(*) FILTER (WHERE status = 'refused')::int AS refused_count,
              COUNT(*) FILTER (WHERE status = 'error')::int AS error_count,
              COALESCE(ROUND(AVG(latency_ms))::int, 0) AS avg_latency_ms
       FROM shijing_ai_chat_logs
       ${whereClause}`,
      [agent, status, pattern, ownerId, options.unassigned ?? false],
    ),
  ]);

  const statsRow = statsResult.rows[0];
  return {
    items: rowsResult.rows.map((row) => ({
      id: row.id,
      traceId: row.trace_id,
      agent: row.agent,
      agentLabel: row.agent_label,
      stageId: row.stage_id,
      stageTitle: row.stage_title,
      sessionType: row.session_type,
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      userInput: row.user_input,
      assistantOutput: row.assistant_output,
      evidence: Array.isArray(row.evidence) ? row.evidence : [],
      model: row.model,
      status: row.status,
      latencyMs: row.latency_ms,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    })),
    total: statsRow?.total ?? 0,
    page,
    pageSize,
    stats: {
      total: statsRow?.total ?? 0,
      okCount: statsRow?.ok_count ?? 0,
      refusedCount: statsRow?.refused_count ?? 0,
      errorCount: statsRow?.error_count ?? 0,
      avgLatencyMs: statsRow?.avg_latency_ms ?? 0,
    },
  };
}

export async function listAiChatLogOwners(
  pool: Pool,
  options: { q?: string; page?: number; pageSize?: number } = {},
): Promise<AiChatLogOwnerListResult> {
  await ensureAiChatLogsSchema(pool);
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.floor(options.pageSize ?? 20)));
  const query = (options.q ?? '').trim().replace(/[\\%_]/g, '\\$&');
  const pattern = query ? `%${query}%` : '';
  const owners = `WITH owners AS (
    SELECT owner_id,
      (ARRAY_AGG(owner_name ORDER BY created_at DESC, id DESC))[1] AS owner_name,
      COUNT(*)::int AS log_count,
      ARRAY_AGG(DISTINCT agent) AS agents,
      (ARRAY_AGG(user_input ORDER BY created_at DESC, id DESC))[1] AS last_input,
      MAX(created_at) AS last_active_at,
      COUNT(*) FILTER (WHERE status = 'ok')::int AS ok_count,
      COUNT(*) FILTER (WHERE status = 'refused')::int AS refused_count,
      COUNT(*) FILTER (WHERE status = 'error')::int AS error_count,
      SUM(latency_ms) AS total_latency_ms
    FROM shijing_ai_chat_logs GROUP BY owner_id
  ), filtered AS (
    SELECT * FROM owners WHERE $1 = '' OR owner_name ILIKE $1 ESCAPE '\\'
      OR owner_id ILIKE $1 ESCAPE '\\'
  )`;
  const [rows, summary] = await Promise.all([
    pool.query<{
      owner_id: string;
      owner_name: string;
      log_count: number;
      agents: AiChatAgent[];
      last_input: string;
      last_active_at: Date | string;
    }>(
      `${owners} SELECT * FROM filtered ORDER BY last_active_at DESC, owner_id LIMIT $2 OFFSET $3`,
      [pattern, pageSize, (page - 1) * pageSize],
    ),
    pool.query<{
      owner_count: number;
      total: number;
      ok_count: number;
      refused_count: number;
      error_count: number;
      avg_latency_ms: number;
    }>(
      `${owners} SELECT COUNT(*)::int AS owner_count,
      COALESCE(SUM(log_count),0)::int AS total,
      COALESCE(SUM(ok_count),0)::int AS ok_count,
      COALESCE(SUM(refused_count),0)::int AS refused_count,
      COALESCE(SUM(error_count),0)::int AS error_count,
      COALESCE(ROUND(SUM(total_latency_ms) / NULLIF(SUM(log_count),0)),0)::int AS avg_latency_ms
      FROM filtered`,
      [pattern],
    ),
  ]);
  const stats = summary.rows[0];
  return {
    items: rows.rows.map((row) => ({
      ownerId: row.owner_id,
      ownerName: row.owner_id ? row.owner_name : '未关联身份',
      logCount: row.log_count,
      agents: row.agents,
      lastInput: row.last_input,
      lastActiveAt:
        row.last_active_at instanceof Date
          ? row.last_active_at.toISOString()
          : String(row.last_active_at),
    })),
    total: stats?.owner_count ?? 0,
    page,
    pageSize,
    stats: {
      total: stats?.total ?? 0,
      okCount: stats?.ok_count ?? 0,
      refusedCount: stats?.refused_count ?? 0,
      errorCount: stats?.error_count ?? 0,
      avgLatencyMs: stats?.avg_latency_ms ?? 0,
    },
  };
}
