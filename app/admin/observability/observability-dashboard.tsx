'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cpu,
  GitBranch,
  Layers,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import {
  DEFAULT_OBSERVABILITY_ALERT_CONFIG,
  type ObservabilityAlertConfig,
  type ObservabilityOverviewResponse,
  type ObservabilityTraceDetailResponse,
} from '@/lib/poetry/observability';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import base from '../users/user-management.module.css';
import styles from './observability.module.css';

type TabId = 'overview' | 'traces' | 'runs' | 'errors' | 'alerts';

const WINDOWS = [
  { hours: 1, label: '近 1 小时' },
  { hours: 24, label: '近 24 小时' },
  { hours: 168, label: '近 7 天' },
  { hours: 720, label: '近 30 天' },
] as const;

const RUN_STATE_LABELS: Record<string, string> = {
  preparing: '准备中',
  outlining: '拟定大纲',
  awaiting_outline_confirmation: '待确认大纲',
  generating: '生成中',
  paused: '已暂停/失败',
  completed: '已完成',
  ended: '已结束',
};

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('zh-CN');
}

function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

function fmtUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}天 ${hours}小时`;
  if (hours > 0) return `${hours}小时 ${mins}分`;
  return `${mins}分钟`;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false });
}

export function ObservabilityDashboard({
  initialTraceId = '',
  initialRunId = '',
}: {
  initialTraceId?: string;
  initialRunId?: string;
}) {
  const { authVersion, ownerId } = useShijingAuth();
  return (
    <ObservabilityContent
      key={`${authVersion}:${ownerId}`}
      initialTraceId={initialTraceId}
      initialRunId={initialRunId}
    />
  );
}

function ObservabilityContent({
  initialTraceId,
  initialRunId,
}: {
  initialTraceId: string;
  initialRunId: string;
}) {
  const { loaded, user, refresh } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  const allowed = loaded && user?.role === 'admin';

  const [windowHours, setWindowHours] = useState<number>(24);
  const [tab, setTab] = useState<TabId>(initialTraceId || initialRunId ? 'traces' : 'overview');
  const [data, setData] = useState<ObservabilityOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [traceQuery, setTraceQuery] = useState(initialTraceId || initialRunId);
  const [traceDetail, setTraceDetail] = useState<ObservabilityTraceDetailResponse | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);

  const [configDraft, setConfigDraft] = useState<ObservabilityAlertConfig>(
    DEFAULT_OBSERVABILITY_ALERT_CONFIG,
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyAlertId, setBusyAlertId] = useState('');

  useEffect(() => {
    if (gateOpen && !loaded) void refresh();
  }, [gateOpen, loaded, refresh]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!allowed || !gateOpen) return;
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/admin/observability?window=${windowHours}`, {
          cache: 'no-store',
        });
        const payload = (await res.json()) as ObservabilityOverviewResponse & { error?: string };
        if (!res.ok) throw new Error(payload.error || '监控数据读取失败。');
        setData(payload);
        setConfigDraft((prev) => (prev.updatedAt === payload.alertConfig.updatedAt && prev.webhookUrl ? prev : payload.alertConfig));
      } catch (err) {
        setError(err instanceof Error ? err.message : '监控数据读取失败。');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [allowed, gateOpen, windowHours],
  );

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  useEffect(() => {
    if (!allowed || !gateOpen || !autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchOverview(true);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [allowed, gateOpen, autoRefresh, fetchOverview]);

  const inspectTrace = useCallback(
    async (input: { traceId?: string; runId?: string }) => {
      if (!allowed || !gateOpen) return;
      const params = new URLSearchParams();
      if (input.runId) params.set('runId', input.runId);
      else if (input.traceId) params.set('traceId', input.traceId);
      if (!params.size) return;
      setTab('traces');
      setTraceLoading(true);
      try {
        const res = await fetch(`/api/admin/observability/trace?${params}`, { cache: 'no-store' });
        const payload = (await res.json()) as ObservabilityTraceDetailResponse & { error?: string };
        if (!res.ok) throw new Error(payload.error || '链路读取失败。');
        setTraceDetail(payload);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '链路读取失败。');
      } finally {
        setTraceLoading(false);
      }
    },
    [allowed, gateOpen],
  );

  useEffect(() => {
    if (allowed && gateOpen && (initialTraceId || initialRunId)) {
      void inspectTrace({ traceId: initialTraceId, runId: initialRunId });
    }
  }, [allowed, gateOpen, initialTraceId, initialRunId, inspectTrace]);

  async function handleAlertAction(id: string, status: 'acknowledged' | 'resolved') {
    setBusyAlertId(id);
    try {
      const res = await fetch('/api/admin/observability/alerts', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(payload.error || '更新失败。');
      toast.success(status === 'resolved' ? '告警已标记为已处理' : '告警已确认');
      await fetchOverview(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '告警更新失败');
    } finally {
      setBusyAlertId('');
    }
  }

  async function handleResolveAllAlerts() {
    setBusyAlertId('all');
    try {
      const res = await fetch('/api/admin/observability/alerts', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'resolve_all' }),
      });
      const payload = (await res.json()) as { resolvedCount?: number; error?: string };
      if (!res.ok) throw new Error(payload.error || '批量处理失败。');
      toast.success(`已批量关闭 ${payload.resolvedCount ?? 0} 条未处理告警`);
      await fetchOverview(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '批量处理失败');
    } finally {
      setBusyAlertId('');
    }
  }

  async function handleSaveConfig(event: FormEvent) {
    event.preventDefault();
    setSavingConfig(true);
    try {
      const res = await fetch('/api/admin/observability/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(configDraft),
      });
      const payload = (await res.json()) as { config?: ObservabilityAlertConfig; error?: string };
      if (!res.ok) throw new Error(payload.error || '保存配置失败。');
      if (payload.config) setConfigDraft(payload.config);
      toast.success('告警阈值配置已保存');
      await fetchOverview(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存配置失败');
    } finally {
      setSavingConfig(false);
    }
  }

  const filteredTraces = useMemo(() => {
    const list = data?.recentTraces ?? [];
    const q = traceQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.traceId.toLowerCase().includes(q) ||
        item.runId.toLowerCase().includes(q) ||
        item.primarySource.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q) ||
        item.errorPreview.toLowerCase().includes(q),
    );
  }, [data?.recentTraces, traceQuery]);

  const maxDailyRequests = useMemo(
    () => Math.max(1, ...(data?.byDay.map((d) => d.requests) ?? [1])),
    [data?.byDay],
  );

  const maxSpanLatency = useMemo(
    () => Math.max(1, ...(traceDetail?.spans.map((s) => s.latencyMs) ?? [1])),
    [traceDetail?.spans],
  );

  return (
    <main className={`${base.page} shijingTokens`} lang="zh-CN">
      <header className={base.header}>
        <Link href="/" className={base.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/admin/ai-logs">AI 对话日志</Link>
          <Link href="/admin/users">用户管理</Link>
          <ShijingAuthMenu compact />
        </nav>
      </header>
      {allowed && <AdminNavigation />}

      <div style={{ marginBottom: '1rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.5rem' }}>系统监控与可观测性中心</h1>
        <p style={{ margin: 0, color: '#6b5f52', fontSize: '0.9rem' }}>
          全链路追踪每次模型决策、工具调用与 Token 消耗，实时聚合课程生成任务、异常聚类、P50/P95/P99 延迟与站内告警。
        </p>
      </div>

      {!loaded ? (
        <p>正在核验管理员身份…</p>
      ) : !allowed ? (
        <p>需要管理员账号。请通过右上角登录后访问。</p>
      ) : (
        <>
          <div className={styles.toolbar}>
            <div className={styles.windowGroup} role="group" aria-label="统计时间窗口">
              {WINDOWS.map((w) => (
                <button
                  key={w.hours}
                  type="button"
                  className={styles.windowBtn}
                  data-active={windowHours === w.hours ? 'true' : 'false'}
                  onClick={() => setWindowHours(w.hours)}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <label style={{ fontSize: '0.82rem', color: '#5c5044', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                />
                30秒自动刷新
              </label>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={loading}
                onClick={() => void fetchOverview(false)}
              >
                <RefreshCw size={14} />
                {loading ? '刷新中…' : '立即刷新'}
              </button>
            </div>
          </div>

          {error && (
            <div className={styles.errorBox} role="alert" style={{ marginBottom: '1rem' }}>
              {error}
            </div>
          )}

          {data && (
            <>
              <div className={styles.healthStrip}>
                <span className={styles.healthDot} aria-hidden="true" />
                <strong>服务健康</strong>
                <span>运行时间：{fmtUptime(data.systemHealth.uptimeSeconds)}</span>
                <span>
                  堆内存：{data.systemHealth.heapUsedMb} / {data.systemHealth.heapTotalMb} MB（RSS{' '}
                  {data.systemHealth.rssMb} MB）
                </span>
                <span>数据库延迟：{data.systemHealth.dbPingMs} ms</span>
                <span>Node {data.systemHealth.nodeVersion}</span>
                <span>更新时间：{fmtTime(data.generatedAt)}</span>
              </div>

              <section className={styles.kpiGrid} aria-label="核心指标">
                <article
                  className={styles.kpiCard}
                  data-tone={
                    data.kpis.errorRatePct >= configDraft.errorRateThresholdPct
                      ? 'danger'
                      : data.kpis.errorRatePct >= 5
                        ? 'warn'
                        : undefined
                  }
                >
                  <span className={styles.kpiLabel}>
                    模型与步骤调用 <Activity size={15} />
                  </span>
                  <strong className={styles.kpiValue}>{fmtNum(data.kpis.totalSpans)}</strong>
                  <span className={styles.kpiSub}>
                    异常 {data.kpis.errorSpans} 次 · 错误率 {data.kpis.errorRatePct}%
                  </span>
                </article>

                <article
                  className={styles.kpiCard}
                  data-tone={
                    data.kpis.p95LatencyMs >= configDraft.p95LatencyThresholdMs ? 'warn' : undefined
                  }
                >
                  <span className={styles.kpiLabel}>
                    响应延迟 P95 <Cpu size={15} />
                  </span>
                  <strong className={styles.kpiValue}>{fmtMs(data.kpis.p95LatencyMs)}</strong>
                  <span className={styles.kpiSub}>
                    P50 {fmtMs(data.kpis.p50LatencyMs)} · P99 {fmtMs(data.kpis.p99LatencyMs)} · 均值{' '}
                    {fmtMs(data.kpis.avgLatencyMs)}
                  </span>
                </article>

                <article className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>
                    Token 消耗 <Layers size={15} />
                  </span>
                  <strong className={styles.kpiValue}>{fmtNum(data.kpis.totalTokens)}</strong>
                  <span className={styles.kpiSub}>
                    输入 {fmtNum(data.kpis.inputTokens)} · 输出 {fmtNum(data.kpis.outputTokens)}
                    {data.kpis.cacheReadTokens > 0
                      ? ` · 缓存命中 ${fmtNum(data.kpis.cacheReadTokens)}`
                      : ''}
                    {data.kpis.archiveTokens > 0
                      ? `（历史归档 ${fmtNum(data.kpis.archiveTokens)}）`
                      : ''}
                  </span>
                </article>

                <article className={styles.kpiCard}>
                  <span className={styles.kpiLabel}>多模态生成用量</span>
                  <strong className={styles.kpiValue}>{data.kpis.imageCount} 张图</strong>
                  <span className={styles.kpiSub}>
                    视频 {data.kpis.videoSeconds} 秒 · 语音 {fmtNum(data.kpis.ttsChars)} 字
                  </span>
                </article>

                <article
                  className={styles.kpiCard}
                  data-tone={data.kpis.failedRuns > 0 ? 'warn' : undefined}
                >
                  <span className={styles.kpiLabel}>
                    全站课程生成 <GitBranch size={15} />
                  </span>
                  <strong className={styles.kpiValue}>{data.kpis.activeRuns} 运行中</strong>
                  <span className={styles.kpiSub}>
                    最近 30 条中暂停/含失败 {data.kpis.failedRuns} 节
                  </span>
                </article>

                <article
                  className={styles.kpiCard}
                  data-tone={
                    data.kpis.criticalAlerts > 0
                      ? 'danger'
                      : data.kpis.openAlerts > 0
                        ? 'warn'
                        : undefined
                  }
                >
                  <span className={styles.kpiLabel}>
                    未处理告警 <Bell size={15} />
                  </span>
                  <strong className={styles.kpiValue}>{data.kpis.openAlerts} 条</strong>
                  <span className={styles.kpiSub}>
                    严重告警 {data.kpis.criticalAlerts} 条 · 站内实时监测中
                  </span>
                </article>
              </section>

              <div className={styles.subTabs} role="tablist" aria-label="监控视图">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'overview'}
                  className={styles.subTab}
                  data-active={tab === 'overview' ? 'true' : 'false'}
                  onClick={() => setTab('overview')}
                >
                  用量与性能总览
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'traces'}
                  className={styles.subTab}
                  data-active={tab === 'traces' ? 'true' : 'false'}
                  onClick={() => setTab('traces')}
                >
                  链路追踪（{data.recentTraces.length}）
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'runs'}
                  className={styles.subTab}
                  data-active={tab === 'runs' ? 'true' : 'false'}
                  onClick={() => setTab('runs')}
                >
                  课程生成监控（{data.recentRuns.length}）
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'errors'}
                  className={styles.subTab}
                  data-active={tab === 'errors' ? 'true' : 'false'}
                  onClick={() => setTab('errors')}
                >
                  异常聚类
                  {data.errorClusters.length > 0 && (
                    <span className={styles.badgeCount}>{data.errorClusters.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'alerts'}
                  className={styles.subTab}
                  data-active={tab === 'alerts' ? 'true' : 'false'}
                  onClick={() => setTab('alerts')}
                >
                  告警与规则配置
                  {data.kpis.openAlerts > 0 && (
                    <span className={styles.badgeCount}>{data.kpis.openAlerts}</span>
                  )}
                </button>
              </div>

              {tab === 'overview' && (
                <>
                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>近 14 日调用与 Token 趋势（含历史用量归档）</h2>
                      <span className={styles.kpiSub}>
                        历史 JSONL 归档累计 {fmtNum(data.kpis.archiveRequests)} 次调用 /{' '}
                        {fmtNum(data.kpis.archiveTokens)} Token
                      </span>
                    </div>
                    {data.byDay.length === 0 ? (
                      <p className={styles.emptyHint}>暂无调用记录，产生 AI 对话或课程生成后将自动采集。</p>
                    ) : (
                      <div className={styles.dailyBars}>
                        {data.byDay.map((d) => {
                          const pct = Math.max(4, Math.round((d.requests / maxDailyRequests) * 100));
                          return (
                            <div
                              key={d.day}
                              className={styles.dailyCol}
                              title={`${d.day}：${d.requests} 次调用，${fmtNum(d.totalTokens)} Token，异常 ${d.errors} 次，图 ${d.images} 张，视频 ${d.videoSeconds} 秒`}
                            >
                              <span className={styles.barMeta}>{d.requests}</span>
                              <div className={styles.barTrack}>
                                <div className={styles.barFill} style={{ height: `${pct}%` }} />
                              </div>
                              <span className={styles.barMeta}>{d.day.slice(5)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>按模型用量与延迟分布</h2>
                    </div>
                    {data.byModel.length === 0 ? (
                      <p className={styles.emptyHint}>所选时间窗口内暂无模型调用记录。</p>
                    ) : (
                      <div className={styles.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>模型</th>
                              <th>类型</th>
                              <th>调用量</th>
                              <th>错误率</th>
                              <th>均值 / P95</th>
                              <th>Token（入 / 出）</th>
                              <th>多模态用量</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.byModel.map((row) => (
                              <tr key={`${row.key}:${row.kind}`}>
                                <td className={styles.mono}>{row.key}</td>
                                <td>
                                  <span className={`${styles.pill} ${styles.pillNeutral}`}>
                                    {row.kind}
                                  </span>
                                </td>
                                <td>{fmtNum(row.requests)}</td>
                                <td>
                                  <span
                                    className={`${styles.pill} ${
                                      row.errorRatePct >= 15
                                        ? styles.pillError
                                        : row.errorRatePct > 0
                                          ? styles.pillWarn
                                          : styles.pillOk
                                    }`}
                                  >
                                    {row.errorCount} ({row.errorRatePct}%)
                                  </span>
                                </td>
                                <td>
                                  {fmtMs(row.avgLatencyMs)} / {fmtMs(row.p95LatencyMs)}
                                </td>
                                <td>
                                  {row.totalTokens > 0
                                    ? `${fmtNum(row.totalTokens)} (${fmtNum(row.inputTokens)} / ${fmtNum(row.outputTokens)})`
                                    : '—'}
                                </td>
                                <td>
                                  {row.quantity > 0 ? `${row.quantity} ${row.unit || ''}` : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>按业务模块性能与工具调用统计</h2>
                    </div>
                    {data.bySource.length === 0 ? (
                      <p className={styles.emptyHint}>所选时间窗口内暂无模块链路记录。</p>
                    ) : (
                      <div className={styles.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>业务模块</th>
                              <th>调用次数</th>
                              <th>工具调用</th>
                              <th>错误率</th>
                              <th>平均延迟</th>
                              <th>P95 延迟</th>
                              <th>总 Token</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.bySource.map((row) => (
                              <tr key={row.source}>
                                <td className={styles.mono}>{row.source}</td>
                                <td>{fmtNum(row.requests)}</td>
                                <td>{fmtNum(row.toolCallCount)}</td>
                                <td>
                                  <span
                                    className={`${styles.pill} ${
                                      row.errorRatePct >= 15
                                        ? styles.pillError
                                        : row.errorRatePct > 0
                                          ? styles.pillWarn
                                          : styles.pillOk
                                    }`}
                                  >
                                    {row.errorCount} ({row.errorRatePct}%)
                                  </span>
                                </td>
                                <td>{fmtMs(row.avgLatencyMs)}</td>
                                <td>{fmtMs(row.p95LatencyMs)}</td>
                                <td>{fmtNum(row.totalTokens)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}

              {tab === 'traces' && (
                <>
                  {(traceLoading || traceDetail) && (
                    <section className={styles.traceDrawer} aria-label="链路瀑布流详情">
                      <div className={styles.panelHead}>
                        <div>
                          <h2>
                            链路时间线详情{' '}
                            <span className={styles.mono}>
                              {traceDetail?.traceId || traceDetail?.runId || ''}
                            </span>
                          </h2>
                          {traceDetail && (
                            <span className={styles.kpiSub}>
                              共 {traceDetail.spanCount} 步 · 累计耗时{' '}
                              {fmtMs(traceDetail.totalLatencyMs)} · 累计 Token{' '}
                              {fmtNum(traceDetail.totalTokens)} · 异常 {traceDetail.errorCount} 步
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() => setTraceDetail(null)}
                        >
                          <X size={14} /> 收起详情
                        </button>
                      </div>

                      {traceLoading ? (
                        <p className={styles.emptyHint}>正在加载链路步骤…</p>
                      ) : !traceDetail || traceDetail.spans.length === 0 ? (
                        <p className={styles.emptyHint}>未找到该 Trace / Run 的步骤记录。</p>
                      ) : (
                        <div className={styles.spanList}>
                          {traceDetail.spans.map((span, idx) => {
                            const barPct = Math.max(
                              3,
                              Math.round((span.latencyMs / maxSpanLatency) * 100),
                            );
                            return (
                              <article
                                key={span.id}
                                className={styles.spanRow}
                                data-status={span.status}
                              >
                                <div className={styles.spanHeader}>
                                  <div className={styles.spanLeft}>
                                    <span className={styles.mono}>#{idx + 1}</span>
                                    <span
                                      className={`${styles.pill} ${
                                        span.status === 'error' ? styles.pillError : styles.pillOk
                                      }`}
                                    >
                                      {span.kind}
                                    </span>
                                    <strong>{span.source}</strong>
                                    {(span.provider || span.model) && (
                                      <span className={styles.mono} style={{ color: '#6b5f52' }}>
                                        {span.provider}:{span.model}
                                      </span>
                                    )}
                                  </div>
                                  <div className={styles.spanRight}>
                                    <span>耗时 {fmtMs(span.latencyMs)}</span>
                                    {span.totalTokens > 0 && (
                                      <span>
                                        Token {fmtNum(span.totalTokens)}（入 {fmtNum(span.inputTokens)} / 出{' '}
                                        {fmtNum(span.outputTokens)}）
                                      </span>
                                    )}
                                    {span.quantity > 0 && (
                                      <span>
                                        产出 {span.quantity} {span.unit}
                                      </span>
                                    )}
                                    <span>{fmtTime(span.createdAt)}</span>
                                  </div>
                                </div>

                                <div className={styles.waterfallTrack}>
                                  <div
                                    className={styles.waterfallBar}
                                    style={{ width: `${barPct}%` }}
                                  />
                                </div>

                                {span.decisionSummary && (
                                  <div className={styles.kpiSub}>
                                    决策摘要：{span.decisionSummary}
                                  </div>
                                )}

                                {span.toolCalls.length > 0 && (
                                  <div className={styles.toolList}>
                                    {span.toolCalls.map((tc, i) => (
                                      <span
                                        key={`${span.id}-tc-${i}`}
                                        className={`${styles.toolChip} ${styles.mono}`}
                                      >
                                        工具: {tc.name}
                                        {tc.argsPreview ? `(${tc.argsPreview})` : ''}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {span.status === 'error' && (span.errorCode || span.errorMessage) && (
                                  <div className={styles.errorBox}>
                                    {span.errorCode ? `[${span.errorCode}] ` : ''}
                                    {span.errorMessage}
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>最近链路列表（点击展开每轮决策与工具调用）</h2>
                      <form
                        className={styles.searchBar}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (traceQuery.trim()) {
                            void inspectTrace({ traceId: traceQuery.trim() });
                          }
                        }}
                      >
                        <input
                          type="search"
                          placeholder="筛选或直查 TraceID / RunID / 模块"
                          value={traceQuery}
                          onChange={(e) => setTraceQuery(e.target.value)}
                        />
                        <button type="submit" className={styles.secondaryBtn}>
                          <Search size={14} /> 直查链路
                        </button>
                      </form>
                    </div>

                    {filteredTraces.length === 0 ? (
                      <p className={styles.emptyHint}>所选窗口内暂无匹配的链路记录。</p>
                    ) : (
                      <div className={styles.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>TraceID / RunID</th>
                              <th>模块</th>
                              <th>用户</th>
                              <th>步骤 / 工具</th>
                              <th>Token</th>
                              <th>累计耗时</th>
                              <th>状态</th>
                              <th>时间</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredTraces.map((tr) => (
                              <tr key={tr.traceId}>
                                <td className={styles.mono}>
                                  <button
                                    type="button"
                                    className={styles.linkBtn}
                                    onClick={() =>
                                      void inspectTrace({
                                        traceId: tr.traceId,
                                        runId: tr.runId || undefined,
                                      })
                                    }
                                  >
                                    {tr.traceId}
                                  </button>
                                  {tr.runId && tr.runId !== tr.traceId && (
                                    <div className={styles.kpiSub}>{tr.runId}</div>
                                  )}
                                </td>
                                <td className={styles.mono}>{tr.primarySource}</td>
                                <td>{tr.ownerName}</td>
                                <td>
                                  {tr.spanCount} 步 / {tr.toolCallCount} 工具
                                </td>
                                <td>{fmtNum(tr.totalTokens)}</td>
                                <td>{fmtMs(tr.totalLatencyMs)}</td>
                                <td>
                                  <span
                                    className={`${styles.pill} ${
                                      tr.status === 'error' ? styles.pillError : styles.pillOk
                                    }`}
                                  >
                                    {tr.status === 'error' ? `异常(${tr.errorCount})` : '正常'}
                                  </span>
                                  {tr.errorPreview && (
                                    <div
                                      className={styles.kpiSub}
                                      style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                      title={tr.errorPreview}
                                    >
                                      {tr.errorPreview}
                                    </div>
                                  )}
                                </td>
                                <td>{fmtTime(tr.startedAt)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}

              {tab === 'runs' && (
                <section className={styles.panel}>
                  <div className={styles.panelHead}>
                    <h2>全站课程生成任务监控（最近 30 条）</h2>
                  </div>
                  {data.recentRuns.length === 0 ? (
                    <p className={styles.emptyHint}>暂无课程生成任务记录。</p>
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>作品 / 任务</th>
                            <th>创作者</th>
                            <th>状态 / 阶段</th>
                            <th>进度 / 素材</th>
                            <th>链路 / Token</th>
                            <th>报错摘要</th>
                            <th>更新时间</th>
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.recentRuns.map((run) => (
                            <tr key={run.id}>
                              <td>
                                <strong>{run.title}</strong>
                                <div className={`${styles.kpiSub} ${styles.mono}`}>{run.id}</div>
                              </td>
                              <td>{run.ownerName}</td>
                              <td>
                                <span
                                  className={`${styles.pill} ${
                                    run.errorMessage || run.state === 'paused'
                                      ? styles.pillError
                                      : run.state === 'completed'
                                        ? styles.pillOk
                                        : styles.pillWarn
                                  }`}
                                >
                                  {RUN_STATE_LABELS[run.state] ?? run.state}
                                </span>
                                {run.step && <div className={styles.kpiSub}>{run.step}</div>}
                              </td>
                              <td>
                                课件 {run.scenesCompleted}/{run.scenesTotal}
                                {run.mediaTotal > 0 && (
                                  <div className={styles.kpiSub}>
                                    素材 {run.mediaTotal} 项
                                    {run.mediaFailed > 0 ? `（失败 ${run.mediaFailed}）` : ''}
                                  </div>
                                )}
                              </td>
                              <td>
                                {run.spanCount} 步 · {fmtNum(run.totalTokens)}
                              </td>
                              <td style={{ maxWidth: 240, color: '#9e2d20', fontSize: '0.8rem' }}>
                                {run.errorMessage || '—'}
                              </td>
                              <td>{fmtTime(run.updatedAt)}</td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.linkBtn}
                                  onClick={() => void inspectTrace({ runId: run.id })}
                                >
                                  查看链路
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {tab === 'errors' && (
                <section className={styles.panel}>
                  <div className={styles.panelHead}>
                    <h2>异常聚合中心（按模块 · 模型 · 错误码归类）</h2>
                  </div>
                  {data.errorClusters.length === 0 ? (
                    <p className={styles.emptyHint}>所选时间窗口内暂无异常记录，运行状态良好。</p>
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>频次</th>
                            <th>模块</th>
                            <th>供应商 / 模型</th>
                            <th>错误码</th>
                            <th>报错摘要</th>
                            <th>最近发生</th>
                            <th>样本链路</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.errorClusters.map((c, idx) => (
                            <tr key={`${c.source}-${c.errorCode}-${idx}`}>
                              <td>
                                <span className={`${styles.pill} ${styles.pillError}`}>
                                  {c.count} 次
                                </span>
                              </td>
                              <td className={styles.mono}>{c.source}</td>
                              <td className={styles.mono}>
                                {c.provider}:{c.model}
                              </td>
                              <td className={styles.mono}>{c.errorCode || '—'}</td>
                              <td style={{ maxWidth: 320, color: '#8f261a' }}>
                                {c.errorMessage || '未知错误'}
                              </td>
                              <td>{fmtTime(c.lastSeenAt)}</td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.linkBtn}
                                  onClick={() =>
                                    void inspectTrace({
                                      traceId: c.sampleTraceId,
                                      runId: c.sampleRunId || undefined,
                                    })
                                  }
                                >
                                  查看链路
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {tab === 'alerts' && (
                <>
                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>实时告警列表</h2>
                      {data.kpis.openAlerts > 0 && (
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          disabled={busyAlertId === 'all'}
                          onClick={() => void handleResolveAllAlerts()}
                        >
                          <CheckCircle2 size={14} /> 全部标记已处理
                        </button>
                      )}
                    </div>
                    {data.alerts.length === 0 ? (
                      <p className={styles.emptyHint}>
                        当前暂无告警记录。当出现模型余额/配额不足、连续失败、错误率飙升或 P95 延迟超标时将自动触发。
                      </p>
                    ) : (
                      <div className={styles.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>级别 / 状态</th>
                              <th>告警标题与详情</th>
                              <th>触发次数</th>
                              <th>最近触发</th>
                              <th>操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.alerts.map((a) => (
                              <tr key={a.id}>
                                <td>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                    <span
                                      className={`${styles.pill} ${
                                        a.severity === 'critical'
                                          ? styles.pillError
                                          : styles.pillWarn
                                      }`}
                                    >
                                      <AlertTriangle size={12} style={{ marginRight: 3 }} />
                                      {a.severity === 'critical' ? '严重' : '警告'}
                                    </span>
                                    <span
                                      className={`${styles.pill} ${
                                        a.status === 'resolved'
                                          ? styles.pillOk
                                          : a.status === 'acknowledged'
                                            ? styles.pillNeutral
                                            : styles.pillError
                                      }`}
                                    >
                                      {a.status === 'open'
                                        ? '未处理'
                                        : a.status === 'acknowledged'
                                          ? '已确认'
                                          : '已处理'}
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <strong>{a.title}</strong>
                                  <div className={styles.kpiSub}>{a.detail}</div>
                                  {a.traceId && (
                                    <button
                                      type="button"
                                      className={styles.linkBtn}
                                      onClick={() =>
                                        void inspectTrace({
                                          traceId: a.traceId,
                                          runId: a.runId || undefined,
                                        })
                                      }
                                    >
                                      排查 Trace: {a.traceId}
                                    </button>
                                  )}
                                </td>
                                <td>{a.count} 次</td>
                                <td>{fmtTime(a.lastSeenAt)}</td>
                                <td>
                                  {a.status !== 'resolved' && (
                                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                                      {a.status === 'open' && (
                                        <button
                                          type="button"
                                          className={styles.secondaryBtn}
                                          disabled={busyAlertId === a.id}
                                          onClick={() => void handleAlertAction(a.id, 'acknowledged')}
                                        >
                                          确认
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className={styles.secondaryBtn}
                                        disabled={busyAlertId === a.id}
                                        onClick={() => void handleAlertAction(a.id, 'resolved')}
                                      >
                                        已处理
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className={styles.panel}>
                    <div className={styles.panelHead}>
                      <h2>告警阈值配置</h2>
                    </div>
                    <form onSubmit={(e) => void handleSaveConfig(e)}>
                      <div className={styles.formGrid}>
                        <label className={styles.field}>
                          滚动错误率告警阈值（%）
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={configDraft.errorRateThresholdPct}
                            onChange={(e) =>
                              setConfigDraft({
                                ...configDraft,
                                errorRateThresholdPct: Number(e.target.value) || 15,
                              })
                            }
                          />
                        </label>
                        <label className={styles.field}>
                          连续失败告警次数
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={configDraft.consecutiveFailureThreshold}
                            onChange={(e) =>
                              setConfigDraft({
                                ...configDraft,
                                consecutiveFailureThreshold: Number(e.target.value) || 3,
                              })
                            }
                          />
                        </label>
                        <label className={styles.field}>
                          P95 延迟告警阈值（ms）
                          <input
                            type="number"
                            min={500}
                            max={120000}
                            step={500}
                            value={configDraft.p95LatencyThresholdMs}
                            onChange={(e) =>
                              setConfigDraft({
                                ...configDraft,
                                p95LatencyThresholdMs: Number(e.target.value) || 15000,
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className={styles.btnRow}>
                        <button type="submit" className={styles.primaryBtn} disabled={savingConfig}>
                          {savingConfig ? '保存中…' : '保存告警阈值'}
                        </button>
                      </div>
                    </form>
                  </section>
                </>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
