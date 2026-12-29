import { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OBSERVABILITY_ALERT_CONFIG } from '@/lib/poetry/observability';
import {
  ensureObservabilitySchema,
  evaluateSpanAlertTriggers,
  readAlertConfig,
  readObservabilityOverview,
  readTraceDetail,
  recordObservabilitySpan,
  resetObservabilityTrackersForTest,
  resolveAllOpenAlerts,
  saveAlertConfig,
  updateAlertStatus,
} from '@/lib/server/observability';
import { runWithObservabilityContext } from '@/lib/server/observability-context';

describe('production observability layer', () => {
  let db: PGlite;
  let pool: Pool;

  beforeAll(async () => {
    db = new PGlite();
    pool = db as unknown as Pool;
    await ensureObservabilitySchema(pool);
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    resetObservabilityTrackersForTest();
    await db.query('DELETE FROM shijing_observability_spans');
    await db.query('DELETE FROM shijing_observability_alerts');
    await db.query('DELETE FROM shijing_observability_settings');
  });

  it('propagates traceId / runId / ownerId through AsyncLocalStorage and returns ordered waterfall', async () => {
    await runWithObservabilityContext(
      { traceId: 'tr_demo_001', runId: 'run_demo_001', ownerId: 'user:alice' },
      async () => {
        await recordObservabilitySpan(
          {
            kind: 'llm',
            source: 'outline',
            provider: 'deepseek',
            model: 'deepseek-chat',
            status: 'ok',
            latencyMs: 1200,
            inputTokens: 800,
            outputTokens: 400,
            toolCalls: [{ name: 'lookupPoem', argsPreview: '{"title":"山行"}', ok: true }],
            decisionSummary: 'finish=stop · steps=2 · tools=[lookupPoem]',
          },
          pool,
        );
        await recordObservabilitySpan(
          {
            kind: 'image',
            source: 'image-step',
            provider: 'seedream',
            model: 'doubao-seedream-4-0-20260415',
            status: 'ok',
            latencyMs: 3400,
            quantity: 1,
            unit: 'image',
          },
          pool,
        );
      },
    );

    const detail = await readTraceDetail(pool, { runId: 'run_demo_001' });
    expect(detail.spanCount).toBe(2);
    expect(detail.totalTokens).toBe(1200);
    expect(detail.totalLatencyMs).toBe(4600);
    expect(detail.spans[0].toolCalls[0]?.name).toBe('lookupPoem');
    expect(detail.spans[1].kind).toBe('image');
    expect(detail.spans[1].traceId).toBe('tr_demo_001');
  });

  it('triggers immediate critical alert on provider quota exhaustion and deduplicates repeated hits', async () => {
    await recordObservabilitySpan(
      {
        traceId: 'tr_quota_1',
        kind: 'image',
        source: 'image-step',
        provider: 'seedream',
        model: 'doubao-seedream-4-0',
        status: 'error',
        latencyMs: 420,
        errorCode: 'HTTP_429',
        errorMessage: 'SetLimitExceeded: free tier quota exhausted',
      },
      pool,
    );
    await recordObservabilitySpan(
      {
        traceId: 'tr_quota_2',
        kind: 'image',
        source: 'image-step',
        provider: 'seedream',
        model: 'doubao-seedream-4-0',
        status: 'error',
        latencyMs: 390,
        errorCode: 'HTTP_429',
        errorMessage: 'SetLimitExceeded: free tier quota exhausted',
      },
      pool,
    );

    const overview = await readObservabilityOverview(pool, { windowHours: 24 });
    expect(overview.kpis.errorSpans).toBe(2);
    expect(overview.kpis.criticalAlerts).toBe(1);
    expect(overview.alerts).toHaveLength(1);
    expect(overview.alerts[0].rule).toBe('provider_quota_or_auth');
    expect(overview.alerts[0].count).toBe(2);
    expect(overview.errorClusters[0]?.count).toBe(2);

    await updateAlertStatus(pool, overview.alerts[0].id, 'acknowledged');
    const afterAck = await readObservabilityOverview(pool, { windowHours: 24 });
    expect(afterAck.alerts[0].status).toBe('acknowledged');

    const closed = await resolveAllOpenAlerts(pool);
    expect(closed).toBe(1);
  });

  it('evaluates consecutive failures, error rate, and latency spikes accurately', () => {
    const tracker = new Map();
    const cfg = { ...DEFAULT_OBSERVABILITY_ALERT_CONFIG, consecutiveFailureThreshold: 3 };

    const a1 = evaluateSpanAlertTriggers(
      { status: 'error', source: 'video-step', provider: 'seedance', model: 'm1', latencyMs: 500, errorCode: '500', errorMessage: 'timeout' },
      cfg,
      tracker,
    );
    const a2 = evaluateSpanAlertTriggers(
      { status: 'error', source: 'video-step', provider: 'seedance', model: 'm1', latencyMs: 500, errorCode: '500', errorMessage: 'timeout' },
      cfg,
      tracker,
    );
    const a3 = evaluateSpanAlertTriggers(
      { status: 'error', source: 'video-step', provider: 'seedance', model: 'm1', latencyMs: 500, errorCode: '500', errorMessage: 'timeout' },
      cfg,
      tracker,
    );
    expect(a1.some((x) => x.rule === 'consecutive_failures')).toBe(false);
    expect(a2.some((x) => x.rule === 'consecutive_failures')).toBe(false);
    expect(a3.some((x) => x.rule === 'consecutive_failures')).toBe(true);

    // Next ok span resets streak, while huge latency triggers high_latency warning
    const a4 = evaluateSpanAlertTriggers(
      { status: 'ok', source: 'video-step', provider: 'seedance', model: 'm1', latencyMs: 35000, errorCode: '', errorMessage: '' },
      cfg,
      tracker,
    );
    expect(a4.some((x) => x.rule === 'high_latency')).toBe(true);
  });

  it('persists alert thresholds and rejects private/localhost webhook URLs', async () => {
    const initial = await readAlertConfig(pool);
    expect(initial.consecutiveFailureThreshold).toBe(3);

    await expect(
      saveAlertConfig(pool, {
        ...initial,
        enabled: true,
        webhookUrl: 'http://127.0.0.1:8080/hook',
      }),
    ).rejects.toThrow();

    const saved = await saveAlertConfig(pool, {
      ...initial,
      enabled: false,
      webhookUrl: '',
      errorRateThresholdPct: 20,
      consecutiveFailureThreshold: 4,
      p95LatencyThresholdMs: 12000,
      cooldownMinutes: 10,
    });
    expect(saved.errorRateThresholdPct).toBe(20);
    expect(saved.consecutiveFailureThreshold).toBe(4);
    expect(saved.p95LatencyThresholdMs).toBe(12000);
  });
});
