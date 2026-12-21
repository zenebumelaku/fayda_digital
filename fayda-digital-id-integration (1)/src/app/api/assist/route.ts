import { NextRequest, NextResponse } from "next/server";
import { askAssistant } from "@/lib/rag/assistant";
import { readSession } from "@/lib/oidc/session";
import { audit, logLine } from "@/lib/audit";
import { detectLocale } from "@/lib/rag/retriever";

export const dynamic = "force-dynamic";

/**
 * POST /api/assist
 * Body: { message: string, locale?: "am" | "en" }
 *
 * The message itself is never logged. Only the outcome, the locale and the
 * escalation decision reach the audit trail.
 */
export async function POST(req: NextRequest) {
  const requestId = crypto.randomUUID().slice(0, 12);
  let payload: { message?: unknown; locale?: unknown };

  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const message = typeof payload.message === "string" ? payload.message.trim().slice(0, 1200) : "";
  if (!message) {
    return NextResponse.json({ error: "empty_message" }, { status: 400 });
  }

  const locale = payload.locale === "en" || payload.locale === "am" ? payload.locale : detectLocale(message);
  const session = await readSession();

  try {
    const result = await askAssistant({
      message,
      locale,
      requesterSub: session?.subFp ?? null,
    });

    await audit({
      action: result.escalated ? "assist.escalate" : "assist.answer",
      outcome: "ok",
      actor: session?.subFp ?? null,
      requestId,
      detail: {
        locale: result.locale,
        escalated: result.escalated,
        reason: result.ticketReason ?? null,
        topDoc: result.hits[0]?.doc.id ?? null,
        score: Number((result.hits[0]?.score ?? 0).toFixed(2)),
        // NOT stored: `message`, hit snippets, any claim value.
      },
      severity: result.escalated ? 2 : 1,
    });

    return NextResponse.json({
      reply: result.reply,
      replySecondary: result.replySecondary ?? null,
      locale: result.locale,
      escalated: result.escalated,
      ticketRef: result.ticketRef ?? null,
      sources: result.hits.slice(0, 3).map((h) => ({
        id: h.doc.id,
        category: h.doc.category,
        score: Number(h.score.toFixed(2)),
      })),
    });
  } catch (err) {
    logLine("error", "assist failed", { requestId, reason: err instanceof Error ? err.message : "unknown" });
    await audit({
      action: "assist.answer",
      outcome: "error",
      requestId,
      detail: { reason: err instanceof Error ? err.name : "unknown" },
      severity: 3,
    });
    return NextResponse.json({ error: "assist_unavailable" }, { status: 500 });
  }
}
