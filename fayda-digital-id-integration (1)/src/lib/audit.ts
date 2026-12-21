import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { fingerprint, redact } from "@/lib/redact";

/**
 * Append an audit record. Every `detail` payload is passed through `redact()`
 * so that no personal data can reach the audit table even by accident.
 */
export async function audit(input: {
  action: string;
  outcome?: "ok" | "denied" | "error";
  /** Raw pairwise sub or session id — fingerprinted before it is stored. */
  actor?: string | null;
  requestId?: string | null;
  detail?: Record<string, unknown>;
  severity?: number;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      action: input.action,
      outcome: input.outcome ?? "ok",
      actorFp: input.actor ? fingerprint(input.actor) : null,
      requestId: input.requestId ?? null,
      detail: (redact(input.detail ?? {}) as Record<string, unknown>) ?? {},
      severity: input.severity ?? 1,
    });
  } catch (err) {
    // Auditing must never break the request path, but a swallowed failure is
    // itself a finding — emit a redacted, non-PII line to stdout.
    console.error("[audit] write failed", {
      action: input.action,
      reason: err instanceof Error ? err.name : "unknown",
    });
  }
}

/** Application log line. Same redaction contract as the audit table. */
export function logLine(
  level: "info" | "warn" | "error",
  message: string,
  detail?: Record<string, unknown>,
): void {
  const payload = detail ? redact(detail) : undefined;
  // eslint-disable-next-line no-console
  console[level](`[fayda-rp] ${message}`, payload ?? "");
}
