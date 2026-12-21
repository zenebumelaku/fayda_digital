import { NextRequest, NextResponse } from "next/server";
import { approveConsent, denyConsent, readConsentRecord } from "@/lib/oidc/session";
import { audit, logLine } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** POST /api/auth/consent  { cid, decision: "allow" | "deny" } */
export async function POST(req: NextRequest) {
  const requestId = crypto.randomUUID().slice(0, 12);
  let body: { cid?: unknown; decision?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const cid = typeof body.cid === "string" ? body.cid : "";
  const decision = body.decision === "allow" ? "allow" : "deny";
  if (!cid) return NextResponse.json({ error: "missing_cid" }, { status: 400 });

  const record = await readConsentRecord(cid);
  if (!record) {
    await audit({ action: "auth.consent", outcome: "denied", requestId, detail: { reason: "expired" }, severity: 2 });
    return NextResponse.json({ error: "consent_expired" }, { status: 410 });
  }

  if (decision === "deny") {
    await denyConsent(cid);
    await audit({
      action: "auth.consent",
      outcome: "denied",
      actor: record.subFp,
      requestId,
      detail: { decision: "deny" },
      severity: 2,
    });
    return NextResponse.json({ ok: true, next: "/login?error=consent_denied" });
  }

  const ok = await approveConsent(cid);
  if (!ok) {
    logLine("warn", "consent approve raced", { requestId });
    return NextResponse.json({ error: "consent_expired" }, { status: 410 });
  }

  await audit({
    action: "auth.consent",
    outcome: "ok",
    actor: record.subFp,
    requestId,
    detail: { decision: "allow", claims: Object.keys(record.claims) },
  });

  return NextResponse.json({ ok: true, next: "/profile" });
}
