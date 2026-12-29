import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createLogger } from '@/lib/logger';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  DEFAULT_OBSERVABILITY_ALERT_CONFIG,
  type ObservabilityAlertConfig,
  type ObservabilityAlertRecord,
  type ObservabilityAlertSeverity,
  type ObservabilityAlertStatus,
  type ObservabilityDailyRow,
  type ObservabilityErrorCluster,
  type ObservabilityGenerationRunRow,
  type ObservabilityModelRow,
  type ObservabilityOverviewResponse,
  type ObservabilitySourceRow,
  type ObservabilitySpanKind,
  type ObservabilitySpanRecord,
  type ObservabilityStatus,
  type ObservabilityToolCallItem,
  type ObservabilityTraceDetailResponse,
  type ObservabilityTraceSummary,
} from '@/lib/poetry/observability';
import {
  createObservabilityTraceId,
  getObservabilityContext,
} from '@/lib/server/observability-context';
import { readUsageRecords } from '@/lib/server/usage-storage';
import { validatePublicUrlForSSRF } from '@/lib/server/ssrf-guard';

const log = createLogger('Observability');

const ensuredPools = new WeakSet<Pool>();

export async function ensureObservabilitySchema(pool: Pool): Promise<void> {
  if (ensuredPools.has(pool)) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS shijing_observability_spans (
      id                TEXT PRIMARY KEY,
      trace_id          TEXT NOT NULL,
      parent_span_id    TEXT NOT NULL DEFAULT '',
      run_id            TEXT NOT NULL DEFAULT '',
      owner_id          TEXT NOT NULL DEFAULT '',
      kind              TEXT NOT NULL,
      source            TEXT NOT NULL,
      name              TEXT NOT NULL DEFAULT '',
      provider          TEXT NOT NULL DEFAULT '',
      model             TEXT NOT NULL DEFAULT '',
      status            TEXT NOT NULL DEFAULT 'ok',
      latency_ms        INTEGER NOT NULL DEFAULT 0,
      input_tokens      INTEGER NOT NULL DEFAULT 0,
      output_tokens     INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      reasoning_tokens  INTEGER NOT NULL DEFAULT 0,
      quantity          DOUBLE PRECISION NOT NULL DEFAULT 0,
      unit              TEXT NOT NULL DEFAULT '',
      tool_calls        JSONB NOT NULL DEFAULT '[]'::jsonb,
      decision_summary  TEXT NOT NULL DEFAULT '',
      error_code        TEXT NOT NULL DEFAULT '',
      error_message     TEXT NOT NULL DEFAULT '',
      metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_spans_created_idx
      ON shijing_observability_spans (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_spans_trace_idx
      ON shijing_observability_spans (trace_id, created_at ASC)`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_spans_run_idx
      ON shijing_observability_spans (run_id, created_at ASC)
      WHERE run_id <> ''`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_spans_status_idx
      ON shijing_observability_spans (status, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS shijing_observability_alerts (
      id            TEXT PRIMARY KEY,
      fingerprint   TEXT NOT NULL,
      rule          TEXT NOT NULL,
      severity      TEXT NOT NULL DEFAULT 'warning',
      title         TEXT NOT NULL,
      detail        TEXT NOT NULL DEFAULT '',
      source        TEXT NOT NULL DEFAULT '',
      provider      TEXT NOT NULL DEFAULT '',
      model         TEXT NOT NULL DEFAULT '',
      trace_id      TEXT NOT NULL DEFAULT '',
      run_id        TEXT NOT NULL DEFAULT '',
      count         INTEGER NOT NULL DEFAULT 1,
      status        TEXT NOT NULL DEFAULT 'open',
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      notified_at   TIMESTAMPTZ,
      resolved_at   TIMESTAMPTZ
    )`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_alerts_status_idx
      ON shijing_observability_alerts (status, last_seen_at DESC)`,
    `CREATE INDEX IF NOT EXISTS shijing_obs_alerts_fp_idx
      ON shijing_observability_alerts (fingerprint, status)`,
    `CREATE TABLE IF NOT EXISTS shijing_observability_settings (
      key        TEXT PRIMARY KEY,
      value      JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  ];
  for (const sql of statements) {
    await pool.query(sql);
  }
  ensuredPools.add(pool);
}

export interface RecordObservabilitySpanInput {
  readonly traceId?: string;
  readonly parentSpanId?: string;
  readonly runId?: string;
  readonly ownerId?: string;
  readonly kind: ObservabilitySpanKind;
  readonly source: string;
  readonly name?: string;
  readonly provider?: string;
  readonly model?: string;
  readonly status?: ObservabilityStatus;
  readonly latencyMs?: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly cacheReadTokens?: number;
  readonly reasoningTokens?: number;
  readonly quantity?: number;
  readonly unit?: string;
  readonly toolCalls?: readonly ObservabilityToolCallItem[];
  readonly decisionSummary?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly metadata?: Record<string, unknown>;
}

interface RollingTrackerEntry {
  consecutiveFailures: number;
  samples: Array<{ ok: boolean; latencyMs: number }>;
}

const TRACKER_KEY = Symbol.for('openmaic.shijing.obs-rolling-tracker');
const globalObs = globalThis as typeof globalThis & {
  [TRACKER_KEY]?: Map<string, RollingTrackerEntry>;
  __shijingObsAlertConfigCache?: { expiresAt: number; value: ObservabilityAlertConfig };
};

function getRollingTracker(): Map<string, RollingTrackerEntry> {
  return (globalObs[TRACKER_KEY] ??= new Map<string, RollingTrackerEntry>());
}

export function resetObservabilityTrackersForTest(): void {
  globalObs[TRACKER_KEY]?.clear();
  globalObs.__shijingObsAlertConfigCache = undefined;
}

const QUOTA_OR_AUTH_RE =
  /quota|insufficient|balance|arrearage|exceeded|free\s*tier|SetLimitExceeded|InvalidApiKey|invalid.?api.?key|unauthorized|forbidden|402|429|401|欠费|余额|额度|配额|授权失败/i;

export interface EvaluatedAlertCandidate {
  readonly fingerprint: string;
  readonly rule: string;
  readonly severity: ObservabilityAlertSeverity;
  readonly title: string;
  readonly detail: string;
}

export function evaluateSpanAlertTriggers(
  span: {
    status: ObservabilityStatus;
    source: string;
    provider: string;
    model: string;
    latencyMs: number;
    errorCode: string;
    errorMessage: string;
  },
  config: ObservabilityAlertConfig,
  tracker: Map<string, RollingTrackerEntry> = getRollingTracker(),
): EvaluatedAlertCandidate[] {
  const alerts: EvaluatedAlertCandidate[] = [];
  const key = `${span.provider || 'unknown'}:${span.source || 'unknown'}`;
  const entry = tracker.get(key) ?? { consecutiveFailures: 0, samples: [] };
  const isError = span.status === 'error';

  if (isError) {
    entry.consecutiveFailures += 1;
  } else {
    entry.consecutiveFailures = 0;
  }
  entry.samples.push({ ok: !isError, latencyMs: Math.max(0, span.latencyMs) });
  if (entry.samples.length > 20) {
    entry.samples.splice(0, entry.samples.length - 20);
  }
  tracker.set(key, entry);

  // 1. Immediate critical alert on provider quota / billing / auth exhaustion
  if (isError && QUOTA_OR_AUTH_RE.test(`${span.errorCode} ${span.errorMessage}`)) {
    alerts.push({
      fingerprint: `provider_quota_or_auth:${span.provider || 'unknown'}:${span.model || span.source}`,
      rule: 'provider_quota_or_auth',
      severity: 'critical',
      title: `模型额度或鉴权异常 · ${span.provider || span.source}`,
      detail: `${span.model ? `[${span.model}] ` : ''}${span.errorCode ? `${span.errorCode}: ` : ''}${span.errorMessage || '上游供应商返回配额或鉴权错误'}`,
    });
  }

  // 2. Consecutive failure streak on same provider/source
  if (
    isError &&
    config.consecutiveFailureThreshold > 0 &&
    entry.consecutiveFailures >= config.consecutiveFailureThreshold
  ) {
    alerts.push({
      fingerprint: `consecutive_failures:${key}`,
      rule: 'consecutive_failures',
      severity: entry.consecutiveFailures >= config.consecutiveFailureThreshold + 2 ? 'critical' : 'warning',
      title: `连续失败告警 · ${span.source}（已连续 ${entry.consecutiveFailures} 次）`,
      detail: `${span.provider ? `${span.provider}:${span.model} ` : ''}${span.errorMessage || span.errorCode || '请求连续失败'}`,
    });
  }

  // 3. Rolling error rate spike (minimum 5 calls in rolling 20-call window)
  if (isError && entry.samples.length >= 5 && config.errorRateThresholdPct > 0) {
    const errors = entry.samples.filter((s) => !s.ok).length;
    const ratePct = Math.round((errors / entry.samples.length) * 100);
    if (ratePct >= config.errorRateThresholdPct) {
      alerts.push({
        fingerprint: `high_error_rate:${key}`,
        rule: 'high_error_rate',
        severity: ratePct >= 50 ? 'critical' : 'warning',
        title: `错误率飙升 · ${span.source}（近 ${entry.samples.length} 次错误率 ${ratePct}%）`,
        detail: `已超过阈值 ${config.errorRateThresholdPct}%，最近报错：${span.errorMessage || span.errorCode || '未知错误'}`,
      });
    }
  }

  // 4. Severe latency spike
  if (config.p95LatencyThresholdMs > 0) {
    const sorted = entry.samples.map((s) => s.latencyMs).sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
    if (span.latencyMs >= config.p95LatencyThresholdMs * 2) {
      alerts.push({
        fingerprint: `high_latency:${key}`,
        rule: 'high_latency',
        severity: 'warning',
        title: `单次超长耗时 · ${span.source}（${(span.latencyMs / 1000).toFixed(1)}s）`,
        detail: `${span.provider ? `${span.provider}:${span.model} ` : ''}单次耗时 ${span.latencyMs}ms，超过 P95 阈值 2 倍（${config.p95LatencyThresholdMs}ms）。`,
      });
    } else if (entry.samples.length >= 5 && p95 >= config.p95LatencyThresholdMs) {
      alerts.push({
        fingerprint: `high_latency:${key}`,
        rule: 'high_latency',
        severity: 'warning',
        title: `P95 延迟超标 · ${span.source}（${(p95 / 1000).toFixed(1)}s）`,
        detail: `近 ${entry.samples.length} 次调用 P95 延迟 ${p95}ms，超过设定阈值 ${config.p95LatencyThresholdMs}ms。`,
      });
    }
  }

  return alerts;
}

export async function readAlertConfig(pool: Pool): Promise<ObservabilityAlertConfig> {
  const cached = globalObs.__shijingObsAlertConfigCache;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  await ensureObservabilitySchema(pool);
  const res = await pool.query<{ value: Partial<ObservabilityAlertConfig>; updated_at: Date }>(
    `SELECT value, updated_at FROM shijing_observability_settings WHERE key = 'alert_config' LIMIT 1`,
  );
  const row = res.rows[0];
  const merged: ObservabilityAlertConfig = {
    enabled: Boolean(row?.value?.enabled ?? DEFAULT_OBSERVABILITY_ALERT_CONFIG.enabled),
    webhookUrl:
      typeof row?.value?.webhookUrl === 'string'
        ? row.value.webhookUrl
        : DEFAULT_OBSERVABILITY_ALERT_CONFIG.webhookUrl,
    errorRateThresholdPct: clampNumber(
      row?.value?.errorRateThresholdPct,
      1,
      100,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.errorRateThresholdPct,
    ),
    consecutiveFailureThreshold: clampNumber(
      row?.value?.consecutiveFailureThreshold,
      1,
      50,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.consecutiveFailureThreshold,
    ),
    p95LatencyThresholdMs: clampNumber(
      row?.value?.p95LatencyThresholdMs,
      500,
      120_000,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.p95LatencyThresholdMs,
    ),
    cooldownMinutes: clampNumber(
      row?.value?.cooldownMinutes,
      1,
      1440,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.cooldownMinutes,
    ),
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
  globalObs.__shijingObsAlertConfigCache = {
    expiresAt: Date.now() + 30_000,
    value: merged,
  };
  return merged;
}

export async function saveAlertConfig(
  pool: Pool,
  input: Partial<ObservabilityAlertConfig>,
): Promise<ObservabilityAlertConfig> {
  await ensureObservabilitySchema(pool);
  const next: ObservabilityAlertConfig = {
    enabled: Boolean(input.enabled),
    webhookUrl: (input.webhookUrl ?? '').trim().slice(0, 500),
    errorRateThresholdPct: clampNumber(
      input.errorRateThresholdPct,
      1,
      100,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.errorRateThresholdPct,
    ),
    consecutiveFailureThreshold: clampNumber(
      input.consecutiveFailureThreshold,
      1,
      50,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.consecutiveFailureThreshold,
    ),
    p95LatencyThresholdMs: clampNumber(
      input.p95LatencyThresholdMs,
      500,
      120_000,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.p95LatencyThresholdMs,
    ),
    cooldownMinutes: clampNumber(
      input.cooldownMinutes,
      1,
      1440,
      DEFAULT_OBSERVABILITY_ALERT_CONFIG.cooldownMinutes,
    ),
  };
  if (next.webhookUrl) {
    const ssrf = await validatePublicUrlForSSRF(next.webhookUrl);
    if (ssrf) {
      throw new Error(`Webhook 地址不合法或指向内网地址：${ssrf}`);
    }
  }
  await pool.query(
    `INSERT INTO shijing_observability_settings (key, value, updated_at)
     VALUES ('alert_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify(next)],
  );
  globalObs.__shijingObsAlertConfigCache = undefined;
  return readAlertConfig(pool);
}

function buildWebhookPayload(webhookUrl: string, title: string, detail: string): unknown {
  const text = `【诗境生产告警】${title}\n${detail}\n时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`;
  try {
    const host = new URL(webhookUrl).hostname.toLowerCase();
    if (host.includes('feishu.cn') || host.includes('larksuite.com')) {
      return { msg_type: 'text', content: { text } };
    }
    if (host.includes('dingtalk.com') || host.includes('qyapi.weixin.qq.com')) {
      return { msgtype: 'text', text: { content: text } };
    }
  } catch {
    // Fall through to generic JSON payload
  }
  return { text, title, detail };
}

export async function dispatchAlertWebhook(
  webhookUrl: string,
  title: string,
  detail: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) return { ok: false, error: '未配置 Webhook 地址。' };
  const ssrf = await validatePublicUrlForSSRF(cleanUrl);
  if (ssrf) return { ok: false, error: `Webhook 地址被安全策略拒绝：${ssrf}` };
  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildWebhookPayload(cleanUrl, title, detail)),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Webhook 返回 HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Webhook 请求失败' };
  }
}

async function persistTriggeredAlerts(
  pool: Pool,
  candidates: readonly EvaluatedAlertCandidate[],
  span: {
    source: string;
    provider: string;
    model: string;
    traceId: string;
    runId: string;
  },
  config: ObservabilityAlertConfig,
): Promise<void> {
  if (candidates.length === 0) return;
  const cooldownMs = config.cooldownMinutes * 60_000;
  for (const item of candidates) {
    const existingRes = await pool.query<{
      id: string;
      notified_at: Date | null;
    }>(
      `SELECT id, notified_at FROM shijing_observability_alerts
       WHERE fingerprint = $1 AND status = 'open'
       ORDER BY last_seen_at DESC LIMIT 1`,
      [item.fingerprint],
    );
    let alertId: string;
    let lastNotifiedMs = 0;
    if (existingRes.rows[0]) {
      alertId = existingRes.rows[0].id;
      lastNotifiedMs = existingRes.rows[0].notified_at
        ? new Date(existingRes.rows[0].notified_at).getTime()
        : 0;
      await pool.query(
        `UPDATE shijing_observability_alerts
         SET count = count + 1,
             severity = $2,
             title = $3,
             detail = $4,
             trace_id = $5,
             run_id = $6,
             last_seen_at = NOW()
         WHERE id = $1`,
        [alertId, item.severity, item.title, item.detail, span.traceId, span.runId],
      );
    } else {
      alertId = `alt_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      await pool.query(
        `INSERT INTO shijing_observability_alerts (
           id, fingerprint, rule, severity, title, detail,
           source, provider, model, trace_id, run_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          alertId,
          item.fingerprint,
          item.rule,
          item.severity,
          item.title,
          item.detail,
          span.source,
          span.provider,
          span.model,
          span.traceId,
          span.runId,
        ],
      );
    }

    if (
      config.enabled &&
      config.webhookUrl &&
      Date.now() - lastNotifiedMs >= cooldownMs
    ) {
      const sent = await dispatchAlertWebhook(
        config.webhookUrl,
        item.title,
        `${item.detail}\n模块：${span.source} | TraceID：${span.traceId}${span.runId ? ` | RunID：${span.runId}` : ''}`,
      );
      if (sent.ok) {
        await pool.query(
          `UPDATE shijing_observability_alerts SET notified_at = NOW() WHERE id = $1`,
          [alertId],
        );
      }
    }
  }
}

/**
 * Record one observability span (LLM step, tool call, image/video/TTS generation,
 * or error) into PostgreSQL and evaluate real-time alert rules.
 * Fire-and-forget safe: never throws to callers.
 */
export async function recordObservabilitySpan(
  input: RecordObservabilitySpanInput,
  explicitPool?: Pool,
): Promise<void> {
  if (!explicitPool && (process.env.VITEST || process.env.NODE_ENV === 'test')) return;
  try {
    const pool = explicitPool ?? (await resolveDefaultPool());
    if (!pool) return;
    await ensureObservabilitySchema(pool);

    const ctx = getObservabilityContext();
    const traceId = (input.traceId || ctx?.traceId || createObservabilityTraceId()).slice(0, 64);
    const parentSpanId = (input.parentSpanId || ctx?.parentSpanId || '').slice(0, 64);
    const runId = (input.runId || ctx?.runId || '').slice(0, 80);
    const ownerId = (input.ownerId || ctx?.ownerId || '').slice(0, 120);
    const status: ObservabilityStatus = input.status ?? 'ok';
    const latencyMs = Math.max(0, Math.round(input.latencyMs ?? 0));
    const source = (input.source || ctx?.route || 'unknown').slice(0, 80);
    const provider = (input.provider || '').slice(0, 60);
    const model = (input.model || '').slice(0, 120);
    const errorCode = (input.errorCode || '').slice(0, 80);
    const errorMessage = (input.errorMessage || '').slice(0, 1000);
    const decisionSummary = (input.decisionSummary || '').slice(0, 500);
    const toolCalls = (input.toolCalls ?? []).slice(0, 24).map((tc) => ({
      name: String(tc.name ?? '').slice(0, 80),
      ...(tc.argsPreview ? { argsPreview: String(tc.argsPreview).slice(0, 220) } : {}),
      ...(typeof tc.ok === 'boolean' ? { ok: tc.ok } : {}),
    }));

    const id = `spn_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await pool.query(
      `INSERT INTO shijing_observability_spans (
         id, trace_id, parent_span_id, run_id, owner_id,
         kind, source, name, provider, model, status, latency_ms,
         input_tokens, output_tokens, cache_read_tokens, reasoning_tokens,
         quantity, unit, tool_calls, decision_summary, error_code, error_message, metadata
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10, $11, $12,
         $13, $14, $15, $16,
         $17, $18, $19::jsonb, $20, $21, $22, $23::jsonb
       )`,
      [
        id,
        traceId,
        parentSpanId,
        runId,
        ownerId,
        input.kind,
        source,
        (input.name || source).slice(0, 120),
        provider,
        model,
        status,
        latencyMs,
        Math.max(0, Math.round(input.inputTokens ?? 0)),
        Math.max(0, Math.round(input.outputTokens ?? 0)),
        Math.max(0, Math.round(input.cacheReadTokens ?? 0)),
        Math.max(0, Math.round(input.reasoningTokens ?? 0)),
        Number.isFinite(input.quantity) ? Number(input.quantity) : 0,
        (input.unit || '').slice(0, 24),
        JSON.stringify(toolCalls),
        decisionSummary,
        errorCode,
        errorMessage,
        JSON.stringify(input.metadata ?? {}),
      ],
    );

    const config = await readAlertConfig(pool);
    const triggered = evaluateSpanAlertTriggers(
      { status, source, provider, model, latencyMs, errorCode, errorMessage },
      config,
    );
    if (triggered.length > 0) {
      await persistTriggeredAlerts(pool, triggered, { source, provider, model, traceId, runId }, config);
    }
  } catch (err) {
    log.warn('Failed to persist observability span (ignored):', err);
  }
}

async function resolveDefaultPool(): Promise<Pool | null> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}

export async function updateAlertStatus(
  pool: Pool,
  alertId: string,
  status: ObservabilityAlertStatus,
): Promise<boolean> {
  await ensureObservabilitySchema(pool);
  const res = await pool.query<{ id: string }>(
    `UPDATE shijing_observability_alerts
     SET status = $2,
         resolved_at = CASE WHEN $2 = 'resolved' THEN NOW() ELSE NULL END
     WHERE id = $1
     RETURNING id`,
    [alertId, status],
  );
  return res.rows.length > 0;
}

export async function resolveAllOpenAlerts(pool: Pool): Promise<number> {
  await ensureObservabilitySchema(pool);
  const res = await pool.query<{ id: string }>(
    `UPDATE shijing_observability_alerts
     SET status = 'resolved', resolved_at = NOW()
     WHERE status IN ('open', 'acknowledged')
     RETURNING id`,
  );
  return res.rows.length;
}

export async function readTraceDetail(
  pool: Pool,
  query: { traceId?: string; runId?: string },
): Promise<ObservabilityTraceDetailResponse> {
  await ensureObservabilitySchema(pool);
  const cleanTrace = (query.traceId ?? '').trim();
  const cleanRun = (query.runId ?? '').trim();
  if (!cleanTrace && !cleanRun) {
    return {
      traceId: '',
      runId: '',
      totalLatencyMs: 0,
      totalTokens: 0,
      spanCount: 0,
      errorCount: 0,
      spans: [],
    };
  }
  const res = cleanRun
    ? await pool.query(
        `SELECT * FROM shijing_observability_spans
         WHERE run_id = $1 OR trace_id = $1
         ORDER BY created_at ASC, id ASC
         LIMIT 200`,
        [cleanRun],
      )
    : await pool.query(
        `SELECT * FROM shijing_observability_spans
         WHERE trace_id = $1 OR run_id = $1
         ORDER BY created_at ASC, id ASC
         LIMIT 200`,
        [cleanTrace],
      );

  const spans: ObservabilitySpanRecord[] = res.rows.map(mapSpanRow);
  const totalLatencyMs = spans.reduce((sum, s) => sum + s.latencyMs, 0);
  const totalTokens = spans.reduce((sum, s) => sum + s.totalTokens, 0);
  const errorCount = spans.filter((s) => s.status === 'error').length;
  return {
    traceId: cleanTrace || spans[0]?.traceId || '',
    runId: cleanRun || spans[0]?.runId || '',
    totalLatencyMs,
    totalTokens,
    spanCount: spans.length,
    errorCount,
    spans,
  };
}

export async function readObservabilityOverview(
  pool: Pool,
  options: { windowHours?: number } = {},
): Promise<ObservabilityOverviewResponse> {
  await ensureObservabilitySchema(pool);
  const windowHours = [1, 24, 168, 720].includes(options.windowHours ?? 24)
    ? (options.windowHours ?? 24)
    : 24;

  const pingStart = Date.now();
  await pool.query('SELECT 1');
  const dbPingMs = Math.max(0, Date.now() - pingStart);

  const [
    kpiRes,
    byModelRes,
    bySourceRes,
    byDayRes,
    errorClustersRes,
    recentTracesRes,
    alertsRes,
    alertConfig,
    recentRuns,
    archiveRecords,
  ] = await Promise.all([
    pool.query<{
      total_spans: number;
      error_spans: number;
      avg_latency_ms: number;
      p50_latency_ms: number;
      p95_latency_ms: number;
      p99_latency_ms: number;
      input_tokens: string;
      output_tokens: string;
      cache_read_tokens: string;
      reasoning_tokens: string;
      image_count: number;
      video_seconds: number;
      tts_chars: number;
      earliest_span_at: Date | null;
    }>(
      `SELECT
         count(*)::int AS total_spans,
         count(*) FILTER (WHERE status = 'error')::int AS error_spans,
         coalesce(round(avg(latency_ms))::int, 0) AS avg_latency_ms,
         coalesce(round(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms))::int, 0) AS p50_latency_ms,
         coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int, 0) AS p95_latency_ms,
         coalesce(round(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms))::int, 0) AS p99_latency_ms,
         coalesce(sum(input_tokens), 0)::text AS input_tokens,
         coalesce(sum(output_tokens), 0)::text AS output_tokens,
         coalesce(sum(cache_read_tokens), 0)::text AS cache_read_tokens,
         coalesce(sum(reasoning_tokens), 0)::text AS reasoning_tokens,
         coalesce(sum(CASE WHEN kind = 'image' THEN quantity ELSE 0 END), 0)::float AS image_count,
         coalesce(sum(CASE WHEN kind = 'video' THEN quantity ELSE 0 END), 0)::float AS video_seconds,
         coalesce(sum(CASE WHEN kind = 'tts' THEN quantity ELSE 0 END), 0)::float AS tts_chars,
         (SELECT min(created_at) FROM shijing_observability_spans) AS earliest_span_at
       FROM shijing_observability_spans
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 hour')`,
      [windowHours],
    ),
    pool.query<{
      provider: string;
      model: string;
      kind: string;
      requests: number;
      error_count: number;
      avg_latency_ms: number;
      p95_latency_ms: number;
      input_tokens: string;
      output_tokens: string;
      quantity: number;
      unit: string;
    }>(
      `SELECT
         coalesce(nullif(provider, ''), 'unknown') AS provider,
         coalesce(nullif(model, ''), kind) AS model,
         kind,
         count(*)::int AS requests,
         count(*) FILTER (WHERE status = 'error')::int AS error_count,
         coalesce(round(avg(latency_ms))::int, 0) AS avg_latency_ms,
         coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int, 0) AS p95_latency_ms,
         coalesce(sum(input_tokens), 0)::text AS input_tokens,
         coalesce(sum(output_tokens), 0)::text AS output_tokens,
         coalesce(sum(quantity), 0)::float AS quantity,
         max(unit) AS unit
       FROM shijing_observability_spans
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 hour')
       GROUP BY 1, 2, 3
       ORDER BY requests DESC
       LIMIT 30`,
      [windowHours],
    ),
    pool.query<{
      source: string;
      requests: number;
      error_count: number;
      avg_latency_ms: number;
      p95_latency_ms: number;
      total_tokens: string;
      tool_call_count: number;
    }>(
      `SELECT
         source,
         count(*)::int AS requests,
         count(*) FILTER (WHERE status = 'error')::int AS error_count,
         coalesce(round(avg(latency_ms))::int, 0) AS avg_latency_ms,
         coalesce(round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int, 0) AS p95_latency_ms,
         coalesce(sum(input_tokens + output_tokens), 0)::text AS total_tokens,
         coalesce(sum(jsonb_array_length(tool_calls)), 0)::int AS tool_call_count
       FROM shijing_observability_spans
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 hour')
       GROUP BY source
       ORDER BY requests DESC
       LIMIT 25`,
      [windowHours],
    ),
    pool.query<{
      day: string;
      requests: number;
      errors: number;
      total_tokens: string;
      images: number;
      video_seconds: number;
    }>(
      `SELECT
         to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS day,
         count(*)::int AS requests,
         count(*) FILTER (WHERE status = 'error')::int AS errors,
         coalesce(sum(input_tokens + output_tokens), 0)::text AS total_tokens,
         coalesce(sum(CASE WHEN kind = 'image' THEN quantity ELSE 0 END), 0)::float AS images,
         coalesce(sum(CASE WHEN kind = 'video' THEN quantity ELSE 0 END), 0)::float AS video_seconds
       FROM shijing_observability_spans
       WHERE created_at >= NOW() - (GREATEST($1::int, 168) * INTERVAL '1 hour')
       GROUP BY 1
       ORDER BY 1 ASC`,
      [windowHours],
    ),
    pool.query<{
      source: string;
      provider: string;
      model: string;
      error_code: string;
      error_message: string;
      count: number;
      last_seen_at: Date;
      sample_trace_id: string;
      sample_run_id: string;
    }>(
      `SELECT
         source,
         provider,
         model,
         error_code,
         left(error_message, 220) AS error_message,
         count(*)::int AS count,
         max(created_at) AS last_seen_at,
         (array_agg(trace_id ORDER BY created_at DESC))[1] AS sample_trace_id,
         (array_agg(run_id ORDER BY created_at DESC))[1] AS sample_run_id
       FROM shijing_observability_spans
       WHERE status = 'error'
         AND created_at >= NOW() - ($1::int * INTERVAL '1 hour')
       GROUP BY 1, 2, 3, 4, 5
       ORDER BY count DESC, last_seen_at DESC
       LIMIT 20`,
      [windowHours],
    ),
    pool.query<{
      trace_id: string;
      run_id: string;
      owner_id: string;
      primary_source: string;
      span_count: number;
      error_count: number;
      tool_call_count: number;
      total_tokens: string;
      total_latency_ms: number;
      error_preview: string;
      started_at: Date;
    }>(
      `SELECT
         trace_id,
         max(run_id) AS run_id,
         max(owner_id) AS owner_id,
         (array_agg(source ORDER BY created_at ASC))[1] AS primary_source,
         count(*)::int AS span_count,
         count(*) FILTER (WHERE status = 'error')::int AS error_count,
         coalesce(sum(jsonb_array_length(tool_calls)), 0)::int AS tool_call_count,
         coalesce(sum(input_tokens + output_tokens), 0)::text AS total_tokens,
         coalesce(sum(latency_ms), 0)::int AS total_latency_ms,
         coalesce(max(CASE WHEN status = 'error' THEN left(error_message, 160) ELSE '' END), '') AS error_preview,
         min(created_at) AS started_at
       FROM shijing_observability_spans
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 hour')
       GROUP BY trace_id
       ORDER BY min(created_at) DESC
       LIMIT 40`,
      [windowHours],
    ),
    pool.query(
      `SELECT * FROM shijing_observability_alerts
       ORDER BY
         CASE status WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END,
         CASE severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
         last_seen_at DESC
       LIMIT 50`,
    ),
    readAlertConfig(pool),
    readRecentGenerationRuns(pool),
    readUsageRecords().catch(() => []),
  ]);

  const ownerIds = new Set<string>();
  for (const row of recentTracesRes.rows) {
    if (row.owner_id) ownerIds.add(row.owner_id);
  }
  for (const run of recentRuns) {
    if (run.ownerId) ownerIds.add(run.ownerId);
  }
  const ownerNames = await resolveOwnerNameMap(pool, [...ownerIds]);

  const kpiRow = kpiRes.rows[0];
  const dbSpans = kpiRow?.total_spans ?? 0;
  const errorSpans = kpiRow?.error_spans ?? 0;
  const dbInputTokens = Number(kpiRow?.input_tokens ?? 0);
  const dbOutputTokens = Number(kpiRow?.output_tokens ?? 0);
  const dbCacheReadTokens = Number(kpiRow?.cache_read_tokens ?? 0);
  const dbReasoningTokens = Number(kpiRow?.reasoning_tokens ?? 0);
  const earliestDbSpanMs = kpiRow?.earliest_span_at
    ? new Date(kpiRow.earliest_span_at).getTime()
    : Number.POSITIVE_INFINITY;
  const windowCutoffMs = Date.now() - windowHours * 3_600_000;

  const alerts: ObservabilityAlertRecord[] = alertsRes.rows.map(mapAlertRow);
  const openAlerts = alerts.filter((a) => a.status === 'open').length;
  const criticalAlerts = alerts.filter((a) => a.status === 'open' && a.severity === 'critical').length;

  const activeRuns = recentRuns.filter(
    (r) => !['completed', 'ended', 'paused'].includes(r.state),
  ).length;
  const failedRuns = recentRuns.filter(
    (r) => Boolean(r.errorMessage) || r.mediaFailed > 0 || r.state === 'paused',
  ).length;

  // Merge historical JSONL usage records that occurred inside the selected window
  // BEFORE observability spans started being written (zero double-counting, and
  // Seedream / Seedance / DeepSeek historical usage shows up immediately).
  let archiveRequests = 0;
  let archiveTokens = 0;
  let windowArchiveRequests = 0;
  let windowArchiveInputTokens = 0;
  let windowArchiveOutputTokens = 0;
  let windowArchiveCacheTokens = 0;
  let windowArchiveReasoningTokens = 0;
  let windowArchiveImages = 0;
  let windowArchiveVideoSeconds = 0;
  let windowArchiveTtsChars = 0;
  const archiveByDay = new Map<string, ObservabilityDailyRow>();
  const archiveByModel = new Map<string, ObservabilityModelRow>();
  for (const rec of archiveRecords) {
    archiveRequests += 1;
    const tok = rec.kind === 'llm' ? rec.inputTokens + rec.outputTokens : 0;
    archiveTokens += tok;
    const day = new Date(rec.createdAt).toISOString().slice(0, 10);
    const prevDay = archiveByDay.get(day) ?? {
      day,
      requests: 0,
      errors: 0,
      totalTokens: 0,
      images: 0,
      videoSeconds: 0,
    };
    archiveByDay.set(day, {
      day,
      requests: prevDay.requests + 1,
      errors: prevDay.errors,
      totalTokens: prevDay.totalTokens + tok,
      images: prevDay.images + (rec.kind === 'image' ? (rec.quantity ?? 0) : 0),
      videoSeconds: prevDay.videoSeconds + (rec.kind === 'video' ? (rec.quantity ?? 0) : 0),
    });

    if (rec.createdAt >= windowCutoffMs && rec.createdAt < earliestDbSpanMs) {
      windowArchiveRequests += 1;
      if (rec.kind === 'llm') {
        windowArchiveInputTokens += rec.inputTokens;
        windowArchiveOutputTokens += rec.outputTokens;
        windowArchiveCacheTokens += rec.cacheReadTokens;
        windowArchiveReasoningTokens += rec.reasoningTokens;
      } else if (rec.kind === 'image') {
        windowArchiveImages += rec.quantity ?? 0;
      } else if (rec.kind === 'video') {
        windowArchiveVideoSeconds += rec.quantity ?? 0;
      } else if (rec.kind === 'tts') {
        windowArchiveTtsChars += rec.quantity ?? 0;
      }

      const mk = `${rec.providerId}:${rec.modelId}:${rec.kind}`;
      const prevM = archiveByModel.get(mk) ?? {
        key: `${rec.providerId}:${rec.modelId}`,
        provider: rec.providerId,
        model: rec.modelId,
        kind: rec.kind,
        requests: 0,
        errorCount: 0,
        errorRatePct: 0,
        avgLatencyMs: 0,
        p95LatencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        quantity: 0,
        unit: rec.unit ?? (rec.kind === 'llm' ? 'token' : ''),
      };
      archiveByModel.set(mk, {
        ...prevM,
        requests: prevM.requests + 1,
        inputTokens: prevM.inputTokens + rec.inputTokens,
        outputTokens: prevM.outputTokens + rec.outputTokens,
        totalTokens: prevM.totalTokens + tok,
        quantity: Math.round((prevM.quantity + (rec.quantity ?? 0)) * 10) / 10,
      });
    }
  }

  const mergedModelMap = new Map<string, ObservabilityModelRow>(archiveByModel);
  for (const row of byModelRes.rows) {
    const mk = `${row.provider}:${row.model}:${row.kind}`;
    const inp = Number(row.input_tokens);
    const out = Number(row.output_tokens);
    const existing = mergedModelMap.get(mk);
    const totalReq = (existing?.requests ?? 0) + row.requests;
    const totalErr = (existing?.errorCount ?? 0) + row.error_count;
    const totalInp = (existing?.inputTokens ?? 0) + inp;
    const totalOut = (existing?.outputTokens ?? 0) + out;
    mergedModelMap.set(mk, {
      key: `${row.provider}:${row.model}`,
      provider: row.provider,
      model: row.model,
      kind: row.kind,
      requests: totalReq,
      errorCount: totalErr,
      errorRatePct: totalReq > 0 ? Math.round((totalErr / totalReq) * 1000) / 10 : 0,
      avgLatencyMs: row.avg_latency_ms,
      p95LatencyMs: row.p95_latency_ms,
      inputTokens: totalInp,
      outputTokens: totalOut,
      totalTokens: totalInp + totalOut,
      quantity: Math.round(((existing?.quantity ?? 0) + row.quantity) * 10) / 10,
      unit: row.unit || existing?.unit || (row.kind === 'llm' ? 'token' : ''),
    });
  }
  const byModel: ObservabilityModelRow[] = [...mergedModelMap.values()]
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 30);

  const totalSpans = dbSpans + windowArchiveRequests;
  const inputTokens = dbInputTokens + windowArchiveInputTokens;
  const outputTokens = dbOutputTokens + windowArchiveOutputTokens;
  const cacheReadTokens = dbCacheReadTokens + windowArchiveCacheTokens;
  const reasoningTokens = dbReasoningTokens + windowArchiveReasoningTokens;

  const bySource: ObservabilitySourceRow[] = bySourceRes.rows.map((row) => ({
    source: row.source,
    requests: row.requests,
    errorCount: row.error_count,
    errorRatePct: row.requests > 0 ? Math.round((row.error_count / row.requests) * 1000) / 10 : 0,
    avgLatencyMs: row.avg_latency_ms,
    p95LatencyMs: row.p95_latency_ms,
    totalTokens: Number(row.total_tokens),
    toolCallCount: row.tool_call_count,
  }));

  const dbDays = new Map<string, ObservabilityDailyRow>();
  for (const row of byDayRes.rows) {
    dbDays.set(row.day, {
      day: row.day,
      requests: row.requests,
      errors: row.errors,
      totalTokens: Number(row.total_tokens),
      images: Math.round(row.images * 10) / 10,
      videoSeconds: Math.round(row.video_seconds * 10) / 10,
    });
  }
  const mergedDays = new Map<string, ObservabilityDailyRow>(archiveByDay);
  for (const [day, row] of dbDays.entries()) {
    mergedDays.set(day, row);
  }
  const byDay = [...mergedDays.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14);

  const errorClusters: ObservabilityErrorCluster[] = errorClustersRes.rows.map((row) => ({
    source: row.source,
    provider: row.provider,
    model: row.model,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    count: row.count,
    lastSeenAt: new Date(row.last_seen_at).toISOString(),
    sampleTraceId: row.sample_trace_id,
    sampleRunId: row.sample_run_id,
  }));

  const recentTraces: ObservabilityTraceSummary[] = recentTracesRes.rows.map((row) => ({
    traceId: row.trace_id,
    runId: row.run_id,
    ownerId: row.owner_id,
    ownerName: ownerNames.get(row.owner_id) ?? (row.owner_id ? row.owner_id : '系统/游客'),
    primarySource: row.primary_source || 'unknown',
    spanCount: row.span_count,
    errorCount: row.error_count,
    toolCallCount: row.tool_call_count,
    totalTokens: Number(row.total_tokens),
    totalLatencyMs: row.total_latency_ms,
    status: row.error_count > 0 ? 'error' : 'ok',
    errorPreview: row.error_preview,
    startedAt: new Date(row.started_at).toISOString(),
  }));

  const enrichedRuns: ObservabilityGenerationRunRow[] = recentRuns.map((run) => ({
    ...run,
    ownerName: ownerNames.get(run.ownerId) ?? (run.ownerId || '未知用户'),
  }));

  const mem = process.memoryUsage();
  return {
    windowHours,
    generatedAt: new Date().toISOString(),
    kpis: {
      totalSpans,
      errorSpans,
      errorRatePct: totalSpans > 0 ? Math.round((errorSpans / totalSpans) * 1000) / 10 : 0,
      avgLatencyMs: kpiRow?.avg_latency_ms ?? 0,
      p50LatencyMs: kpiRow?.p50_latency_ms ?? 0,
      p95LatencyMs: kpiRow?.p95_latency_ms ?? 0,
      p99LatencyMs: kpiRow?.p99_latency_ms ?? 0,
      totalTokens: inputTokens + outputTokens,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      reasoningTokens,
      imageCount: Math.round(((kpiRow?.image_count ?? 0) + windowArchiveImages) * 10) / 10,
      videoSeconds: Math.round(((kpiRow?.video_seconds ?? 0) + windowArchiveVideoSeconds) * 10) / 10,
      ttsChars: Math.round((kpiRow?.tts_chars ?? 0) + windowArchiveTtsChars),
      openAlerts,
      criticalAlerts,
      activeRuns,
      failedRuns,
      archiveRequests,
      archiveTokens,
    },
    byModel,
    bySource,
    byDay,
    errorClusters,
    recentTraces,
    recentRuns: enrichedRuns,
    alerts,
    alertConfig,
    systemHealth: {
      uptimeSeconds: Math.round(process.uptime()),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      rssMb: Math.round(mem.rss / 1024 / 1024),
      dbPingMs,
      nodeVersion: process.version,
    },
  };
}

async function readRecentGenerationRuns(pool: Pool): Promise<ObservabilityGenerationRunRow[]> {
  try {
    const res = await pool.query<{
      id: string;
      owner_id: string;
      input: { customPoem?: { title?: string }; requirement?: string } | null;
      outline: { courseTitle?: string } | null;
      state: string;
      step: string | null;
      scenes_completed: number;
      scenes_total: number;
      error: { message?: string; errorCode?: string } | null;
      media_summary: { total?: number; failed?: number } | null;
      created_at: Date;
      updated_at: Date;
      span_count: number;
      total_tokens: string;
    }>(
      `SELECT
         r.id, r.owner_id, r.input, r.outline, r.state, r.step,
         r.scenes_completed, r.scenes_total, r.error, r.media_summary,
         r.created_at, r.updated_at,
         coalesce(s.span_count, 0)::int AS span_count,
         coalesce(s.total_tokens, 0)::text AS total_tokens
       FROM generation_runs r
       LEFT JOIN (
         SELECT run_id, count(*)::int AS span_count, sum(input_tokens + output_tokens) AS total_tokens
         FROM shijing_observability_spans
         WHERE run_id <> ''
         GROUP BY run_id
       ) s ON s.run_id = r.id
       ORDER BY r.updated_at DESC
       LIMIT 30`,
    );
    return res.rows.map((row) => ({
      id: row.id,
      ownerId: row.owner_id,
      ownerName: row.owner_id,
      title:
        row.input?.customPoem?.title ||
        row.outline?.courseTitle ||
        row.input?.requirement?.slice(0, 40) ||
        row.id,
      state: row.state,
      step: row.step || '',
      scenesCompleted: Number(row.scenes_completed ?? 0),
      scenesTotal: Number(row.scenes_total ?? 0),
      errorMessage: row.error?.message || row.error?.errorCode || '',
      mediaTotal: Number(row.media_summary?.total ?? 0),
      mediaFailed: Number(row.media_summary?.failed ?? 0),
      spanCount: row.span_count,
      totalTokens: Number(row.total_tokens),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  } catch {
    return [];
  }
}

async function resolveOwnerNameMap(pool: Pool, ownerIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const userIds: string[] = [];
  const userIdToOwnerId = new Map<string, string>();
  for (const oid of ownerIds) {
    if (oid.startsWith('anon:') || oid.startsWith('guest:')) {
      map.set(oid, '游客');
      continue;
    }
    const match = oid.match(/^(?:owner:)?user:(.+)$/);
    if (match) {
      userIds.push(match[1]);
      userIdToOwnerId.set(match[1], oid);
    }
  }
  if (userIds.length === 0) return map;
  try {
    const res = await pool.query<{ id: string; username: string; display_name: string }>(
      `SELECT id, username, display_name FROM shijing_users WHERE id = ANY($1::text[])`,
      [userIds],
    );
    for (const row of res.rows) {
      const oid = userIdToOwnerId.get(row.id);
      if (oid) {
        map.set(oid, row.display_name ? `${row.display_name} (@${row.username})` : row.username);
      }
    }
  } catch {
    // shijing_users optional in isolated test DBs
  }
  return map;
}

function mapSpanRow(row: Record<string, unknown>): ObservabilitySpanRecord {
  const inputTokens = Number(row.input_tokens ?? 0);
  const outputTokens = Number(row.output_tokens ?? 0);
  return {
    id: String(row.id),
    traceId: String(row.trace_id),
    parentSpanId: String(row.parent_span_id ?? ''),
    runId: String(row.run_id ?? ''),
    ownerId: String(row.owner_id ?? ''),
    kind: String(row.kind) as ObservabilitySpanKind,
    source: String(row.source),
    name: String(row.name ?? ''),
    provider: String(row.provider ?? ''),
    model: String(row.model ?? ''),
    status: String(row.status ?? 'ok') as ObservabilityStatus,
    latencyMs: Number(row.latency_ms ?? 0),
    inputTokens,
    outputTokens,
    cacheReadTokens: Number(row.cache_read_tokens ?? 0),
    reasoningTokens: Number(row.reasoning_tokens ?? 0),
    totalTokens: inputTokens + outputTokens,
    quantity: Number(row.quantity ?? 0),
    unit: String(row.unit ?? ''),
    toolCalls: Array.isArray(row.tool_calls) ? (row.tool_calls as ObservabilityToolCallItem[]) : [],
    decisionSummary: String(row.decision_summary ?? ''),
    errorCode: String(row.error_code ?? ''),
    errorMessage: String(row.error_message ?? ''),
    metadata:
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: new Date(row.created_at as string | Date).toISOString(),
  };
}

function mapAlertRow(row: Record<string, unknown>): ObservabilityAlertRecord {
  return {
    id: String(row.id),
    fingerprint: String(row.fingerprint),
    rule: String(row.rule),
    severity: String(row.severity ?? 'warning') as ObservabilityAlertSeverity,
    title: String(row.title),
    detail: String(row.detail ?? ''),
    source: String(row.source ?? ''),
    provider: String(row.provider ?? ''),
    model: String(row.model ?? ''),
    traceId: String(row.trace_id ?? ''),
    runId: String(row.run_id ?? ''),
    count: Number(row.count ?? 1),
    status: String(row.status ?? 'open') as ObservabilityAlertStatus,
    firstSeenAt: new Date(row.first_seen_at as string | Date).toISOString(),
    lastSeenAt: new Date(row.last_seen_at as string | Date).toISOString(),
    notifiedAt: row.notified_at ? new Date(row.notified_at as string | Date).toISOString() : null,
    resolvedAt: row.resolved_at ? new Date(row.resolved_at as string | Date).toISOString() : null,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}
