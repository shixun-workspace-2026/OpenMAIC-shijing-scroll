export type ObservabilitySpanKind =
  | 'llm'
  | 'tool'
  | 'image'
  | 'video'
  | 'tts'
  | 'asr'
  | 'generation_step'
  | 'http';

export type ObservabilityStatus = 'ok' | 'error' | 'warning';

export interface ObservabilityToolCallItem {
  readonly name: string;
  readonly argsPreview?: string;
  readonly ok?: boolean;
}

export interface ObservabilitySpanRecord {
  readonly id: string;
  readonly traceId: string;
  readonly parentSpanId: string;
  readonly runId: string;
  readonly ownerId: string;
  readonly kind: ObservabilitySpanKind;
  readonly source: string;
  readonly name: string;
  readonly provider: string;
  readonly model: string;
  readonly status: ObservabilityStatus;
  readonly latencyMs: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly reasoningTokens: number;
  readonly totalTokens: number;
  readonly quantity: number;
  readonly unit: string;
  readonly toolCalls: readonly ObservabilityToolCallItem[];
  readonly decisionSummary: string;
  readonly errorCode: string;
  readonly errorMessage: string;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export type ObservabilityAlertSeverity = 'critical' | 'warning' | 'info';
export type ObservabilityAlertStatus = 'open' | 'acknowledged' | 'resolved';

export interface ObservabilityAlertRecord {
  readonly id: string;
  readonly fingerprint: string;
  readonly rule: string;
  readonly severity: ObservabilityAlertSeverity;
  readonly title: string;
  readonly detail: string;
  readonly source: string;
  readonly provider: string;
  readonly model: string;
  readonly traceId: string;
  readonly runId: string;
  readonly count: number;
  readonly status: ObservabilityAlertStatus;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly notifiedAt: string | null;
  readonly resolvedAt: string | null;
}

export interface ObservabilityAlertConfig {
  readonly enabled: boolean;
  readonly webhookUrl: string;
  readonly errorRateThresholdPct: number;
  readonly consecutiveFailureThreshold: number;
  readonly p95LatencyThresholdMs: number;
  readonly cooldownMinutes: number;
  readonly updatedAt?: string;
}

export const DEFAULT_OBSERVABILITY_ALERT_CONFIG: ObservabilityAlertConfig = {
  enabled: false,
  webhookUrl: '',
  errorRateThresholdPct: 15,
  consecutiveFailureThreshold: 3,
  p95LatencyThresholdMs: 15000,
  cooldownMinutes: 15,
};

export interface ObservabilityKpis {
  readonly totalSpans: number;
  readonly errorSpans: number;
  readonly errorRatePct: number;
  readonly avgLatencyMs: number;
  readonly p50LatencyMs: number;
  readonly p95LatencyMs: number;
  readonly p99LatencyMs: number;
  readonly totalTokens: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly reasoningTokens: number;
  readonly imageCount: number;
  readonly videoSeconds: number;
  readonly ttsChars: number;
  readonly openAlerts: number;
  readonly criticalAlerts: number;
  readonly activeRuns: number;
  readonly failedRuns: number;
  readonly archiveRequests: number;
  readonly archiveTokens: number;
}

export interface ObservabilityModelRow {
  readonly key: string;
  readonly provider: string;
  readonly model: string;
  readonly kind: string;
  readonly requests: number;
  readonly errorCount: number;
  readonly errorRatePct: number;
  readonly avgLatencyMs: number;
  readonly p95LatencyMs: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly quantity: number;
  readonly unit: string;
}

export interface ObservabilitySourceRow {
  readonly source: string;
  readonly requests: number;
  readonly errorCount: number;
  readonly errorRatePct: number;
  readonly avgLatencyMs: number;
  readonly p95LatencyMs: number;
  readonly totalTokens: number;
  readonly toolCallCount: number;
}

export interface ObservabilityDailyRow {
  readonly day: string;
  readonly requests: number;
  readonly errors: number;
  readonly totalTokens: number;
  readonly images: number;
  readonly videoSeconds: number;
}

export interface ObservabilityErrorCluster {
  readonly source: string;
  readonly provider: string;
  readonly model: string;
  readonly errorCode: string;
  readonly errorMessage: string;
  readonly count: number;
  readonly lastSeenAt: string;
  readonly sampleTraceId: string;
  readonly sampleRunId: string;
}

export interface ObservabilityTraceSummary {
  readonly traceId: string;
  readonly runId: string;
  readonly ownerId: string;
  readonly ownerName: string;
  readonly primarySource: string;
  readonly spanCount: number;
  readonly errorCount: number;
  readonly toolCallCount: number;
  readonly totalTokens: number;
  readonly totalLatencyMs: number;
  readonly status: ObservabilityStatus;
  readonly errorPreview: string;
  readonly startedAt: string;
}

export interface ObservabilityGenerationRunRow {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerName: string;
  readonly title: string;
  readonly state: string;
  readonly step: string;
  readonly scenesCompleted: number;
  readonly scenesTotal: number;
  readonly errorMessage: string;
  readonly mediaTotal: number;
  readonly mediaFailed: number;
  readonly spanCount: number;
  readonly totalTokens: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ObservabilitySystemHealth {
  readonly uptimeSeconds: number;
  readonly heapUsedMb: number;
  readonly heapTotalMb: number;
  readonly rssMb: number;
  readonly dbPingMs: number;
  readonly nodeVersion: string;
}

export interface ObservabilityOverviewResponse {
  readonly windowHours: number;
  readonly generatedAt: string;
  readonly kpis: ObservabilityKpis;
  readonly byModel: readonly ObservabilityModelRow[];
  readonly bySource: readonly ObservabilitySourceRow[];
  readonly byDay: readonly ObservabilityDailyRow[];
  readonly errorClusters: readonly ObservabilityErrorCluster[];
  readonly recentTraces: readonly ObservabilityTraceSummary[];
  readonly recentRuns: readonly ObservabilityGenerationRunRow[];
  readonly alerts: readonly ObservabilityAlertRecord[];
  readonly alertConfig: ObservabilityAlertConfig;
  readonly systemHealth: ObservabilitySystemHealth;
}

export interface ObservabilityTraceDetailResponse {
  readonly traceId: string;
  readonly runId: string;
  readonly totalLatencyMs: number;
  readonly totalTokens: number;
  readonly spanCount: number;
  readonly errorCount: number;
  readonly spans: readonly ObservabilitySpanRecord[];
}
