/** Polling fallbacks and stream limits shared by route implementations and tests. */
// Polling catches missed LISTEN/NOTIFY notifications after disconnects.
export const OWNER_EVENT_POLL_INTERVAL_MS = 30_000;
export const SSE_HEARTBEAT_INTERVAL_MS = 25_000;
export const OWNER_EVENT_REPLAY_LIMIT = 1_000;
export const POLL_INTERVAL_MS = 5_000;
// A terminal session can resume; keep its polling backoff bounded.
export const TERMINAL_POLL_INTERVAL_MS = 10_000;
// How often the stage stream rechecks the document revision.
export const STAGE_FRESHNESS_POLL_INTERVAL_MS = 5_000;
