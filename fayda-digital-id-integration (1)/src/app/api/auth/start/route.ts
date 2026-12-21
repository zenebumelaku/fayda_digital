import { NextRequest, NextResponse } from "next/server";
import { buildAuthorizationUrl } from "@/lib/oidc/flow";
import { createPendingAuth } from "@/lib/oidc/session";
import { resolveEndpoints } from "@/lib/oidc/discovery";
import { oidc } from "@/lib/oidc/config";
import { audit, logLine } from "@/lib/audit";
import { redirectTo } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/start?locale=am
 * Builds the authorization request: fresh state, nonce and PKCE verifier,
 * stored server-side; the browser only ever carries the redirect.
 */
export async function GET(req: NextRequest) {
  const requestId = crypto.randomUUID().slice(0, 12);
  const locale = req.nextUrl.searchParams.get("locale") === "en" ? "en" : "am";

  if (!oidc.clientId) {
    // No sandbox credentials in env — say so in the UI instead of failing blank.
    logLine("warn", "client id missing", { hint: "ESIGNET_CLIENT_ID" });
    await audit({
      action: "auth.start",
      outcome: "error",
      requestId,
      detail: { reason: "client_not_configured" },
      severity: 2,
    });
    return NextResponse.redirect(redirectTo(req, "/login?error=client_not_configured"), 302);
  }

  try {
    const pending = await createPendingAuth();
    const url = await buildAuthorizationUrl({ ...pending, locale });
    const { endpoints, source } = await resolveEndpoints();

    await audit({
      action: "auth.start",
      outcome: "ok",
      requestId,
      detail: { locale, discovery: source, endpoint: endpoints.authorization_endpoint },
    });

    return NextResponse.redirect(redirectTo(req, url), 302);
  } catch (err) {
    logLine("error", "auth start failed", {
      requestId,
      reason: err instanceof Error ? err.message : "unknown",
    });
    await audit({ action: "auth.start", outcome: "error", requestId, severity: 3 });
    return NextResponse.json({ error: "auth_start_failed" }, { status: 500 });
  }
}
