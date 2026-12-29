import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export interface ObservabilityContext {
  readonly traceId: string;
  readonly parentSpanId?: string;
  readonly runId?: string;
  readonly ownerId?: string;
  readonly route?: string;
  readonly agent?: string;
}

const CONTEXT_KEY = Symbol.for('openmaic.shijing.observability-context');
const globalCtx = globalThis as typeof globalThis & {
  [CONTEXT_KEY]?: AsyncLocalStorage<ObservabilityContext>;
};

const storage = (globalCtx[CONTEXT_KEY] ??= new AsyncLocalStorage<ObservabilityContext>());

export function createObservabilityTraceId(): string {
  return randomUUID().replace(/-/g, '').slice(0, 12);
}

export function getObservabilityContext(): ObservabilityContext | undefined {
  return storage.getStore();
}

export function runWithObservabilityContext<T>(
  partial: Partial<ObservabilityContext>,
  fn: () => T,
): T {
  const parent = storage.getStore();
  const next: ObservabilityContext = {
    traceId: partial.traceId || parent?.traceId || createObservabilityTraceId(),
    parentSpanId: partial.parentSpanId ?? parent?.parentSpanId,
    runId: partial.runId ?? parent?.runId,
    ownerId: partial.ownerId ?? parent?.ownerId,
    route: partial.route ?? parent?.route,
    agent: partial.agent ?? parent?.agent,
  };
  return storage.run(next, fn);
}
