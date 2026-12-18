import type { LogRecordProcessor, ReadWriteLogRecord } from "@opentelemetry/sdk-logs";

/**
 * The exported event vocabulary. An unlisted `msg` becomes `application.event` (ADR-34); the coverage test
 * requires every literal listed or recorded as opaque. An entry needs a constant body and attributes
 * carrying no request- or model-chosen value.
 */
const SAFE_EVENTS = new Set([
  "admin two-factor reset",
  "api.call",
  "auth.api.call",
  "delivery response snippets redacted",
  "draft assistant turn",
  "draft assistant tool call rejected",
  "draft assistant tool refused",
  "draft assistant provider failure",
  "agent proposal accepted",
  "agent proposal refused",
  "agent edit refused",
  "agent accept refused",
  "agent adopt refused",
  "agent hold refused",
  "approval requests expired",
  "handled error",
  "http exception",
  "listening",
  "origin.belt.refused",
  "outbox delivery pass",
  "outbox delivery pass failed",
  "outbound mail send failed",
  "outbox payload answers redacted",
  "release confirmation results purged",
  "request",
  "retention sweep",
  "scheduler task failed",
  "shutdown complete",
  "shutting down",
  "the environment set and the configuration disagree",
  "theme derive logo dropped",
  "theme derive refused",
  "could not check the environment set against control.environments",
  "unhandled error",
]);

const SAFE_ATTRIBUTES = new Set([
  "beltRoute",
  "beltFetchSite",
  "beltOrigin",
  "beltOutcome",
  "requestId",
  "method",
  "path",
  "status",
  "durationMs",
  "code",
  "errorId",
  // An operator's own name for an environment or a schema, chosen by the deployment rather than by a request
  // (ADR-40).
  "environment",
  "scheduler",
  "expiredCount",
  "redactedCount",
  "claimed",
  "delivered",
  "failed",
  "deadLettered",
]);

export function safeEventName(body: unknown): string {
  return typeof body === "string" && SAFE_EVENTS.has(body) ? body : "application.event";
}

function allowlist(record: ReadWriteLogRecord): void {
  record.setBody(safeEventName(record.body));
  for (const key of Object.keys(record.attributes)) {
    if (!SAFE_ATTRIBUTES.has(key)) delete record.attributes[key];
  }
}

/**
 * Runs synchronously, before the batch processor can retain a record. Exports nothing itself: the next
 * processor owns buffering and delivery.
 */
export function allowlistingLogRecordProcessor(): LogRecordProcessor {
  return {
    onEmit: allowlist,
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  };
}
