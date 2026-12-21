import { NextRequest, NextResponse } from "next/server";
import {
  exchangeCode,
  fetchUserinfo,
  OidcError,
  projectMinimumClaims,
  verifyIdToken,
} from "@/lib/oidc/flow";
import { consumePendingAuth, createConsentRecord } from "@/lib/oidc/session";
import { resolveEndpoints } from "@/lib/oidc/discovery";
import { oidc } from "@/lib/oidc/config";
import { fingerprint } from "@/lib/redact";
import { audit, logLine } from "@/lib/audit";
import { redirectTo } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/callback
 *
 * Validates, in order: provider error → `state` (single-use, server-held) →
 * `iss` (when the AS publishes it) → code exchange with PKCE verifier →
 * ID token signature/iss/aud/exp/nonce/auth_time/acr → userinfo signature.
 * Only then is a consent record created. Nothing is issued to the browser yet.
 */
export async function GET(req: NextRequest) {
  const requestId = crypto.randomUUID().slice(0, 12);
  const p = req.nextUrl.searchParams;

  const fail = async (reason: string, code: string, severity = 3) => {
    await audit({
      action: "auth.callback",
      outcome: "denied",
      requestId,
      detail: { reason, code },
      severity,
    });
    logLine("warn", "auth callback rejected", { requestId, reason, code });
    return NextResponse.redirect(redirectTo(req, `/login?error=${encodeURIComponent(code)}`), 302);
  };

  const providerError = p.get("error");
  if (providerError) {
    return fail(`provider:${providerError}`, providerError, 2);
  }

  const code = p.get("code");
  const state = p.get("state");
  if (!code || !state) return fail("missing_code_or_state", "invalid_request");

  // ── state: single-use, bound to this browser's in-flight request ──────────
  const pending = await consumePendingAuth(state);
  if (!pending || pending.state !== state) {
    return fail("state_mismatch", "state_mismatch");
  }

  // ── iss: FAPI-style issuer check on the authorization response ────────────
  const { endpoints } = await resolveEndpoints();
  const responseIss = p.get("iss");
  if (responseIss && endpoints.issuer && responseIss !== endpoints.issuer) {
    return fail("issuer_mismatch", "iss_mismatch");
  }

  try {
    const tokens = await exchangeCode({
      code,
      codeVerifier: pending.codeVerifier,
      redirectUri: oidc.redirectUri,
    });

    if (!tokens.id_token) return fail("missing_id_token", "invalid_token");

    const idToken = await verifyIdToken(tokens.id_token, { nonce: pending.nonce });

    // ── userinfo: the only place eSignet puts user claims ──────────────────
    const raw = await fetchUserinfo(tokens.access_token);
    const claims = projectMinimumClaims(raw);

    const consentId = await createConsentRecord({
      subFp: fingerprint(idToken.sub),
      claims,
      acr: idToken.acr ?? "",
      authTime: new Date((idToken.auth_time ?? idToken.iat) * 1000),
    });

    await audit({
      action: "auth.callback",
      outcome: "ok",
      actor: idToken.sub,
      requestId,
      detail: {
        acr: idToken.acr,
        claimKeys: Object.keys(claims),
        expiresIn: idToken.exp - Math.floor(Date.now() / 1000),
        // `raw` is never logged — only the key names of what we kept.
      },
    });

    return NextResponse.redirect(redirectTo(req, `/consent?c=${consentId}`), 302);
  } catch (err) {
    if (err instanceof OidcError) {
      return fail(err.message, err.code, 3);
    }
    logLine("error", "auth callback failed", {
      requestId,
      reason: err instanceof Error ? err.message : "unknown",
    });
    await audit({ action: "auth.callback", outcome: "error", requestId, severity: 3 });
    return NextResponse.redirect(redirectTo(req, "/login?error=internal"), 302);
  }
}
