import type { Metadata } from 'next';
import '../../../tokens.css';
import { ObservabilityDashboard } from './observability-dashboard';

export const metadata: Metadata = { title: '系统监控与告警 · 诗境管理' };

export default async function AdminObservabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ traceId?: string; runId?: string }>;
}) {
  const params = await searchParams;
  const initialTraceId = typeof params.traceId === 'string' ? params.traceId.trim().slice(0, 80) : '';
  const initialRunId = typeof params.runId === 'string' ? params.runId.trim().slice(0, 80) : '';
  return <ObservabilityDashboard initialTraceId={initialTraceId} initialRunId={initialRunId} />;
}
