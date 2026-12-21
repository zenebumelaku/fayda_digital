import {
  createRemoteJWKSet,
  compactDecrypt,
  jwtVerify,
  decodeProtectedHeader,
  type JWK,
} from "jose";
import { oidc } from "@/lib/oidc/config";
import { resolveEndpoints, resolveJwksUri } from "@/lib/oidc/discovery";
import { buildClientAssertion } from "@/lib/oidc/client-assertion";
import { challengeS256 } from "@/lib/oidc/pkce";

// ── Authorization request ────────────────────────────────────────────────────

export type AuthRequest = {
  state: string;
  nonce: string;
  codeVerifier: string;
  locale?: "am" | "en";
};

export async function buildAuthorizationUrl(req: AuthRequest): Promise<string> {
  const { endpoints } = await resolveEndpoints();
  const url = new URL(endpoints.authorization_endpoint);

  const claims = {
    userinfo: {
      name: { essential: true },
      phone_number: { essential: true },
      // Explicitly declined — the demo service has no use for them.
      email: { essential: false },
      address: { essential: false },
      birthdate: { essential: false },
      gender: { essential: false },
      picture: { essential: false },
    },
    id_token: {},
  };

  const params: Record<string, string> = {
    scope: oidc.scopes.join(" "),
    response_type: "code",
    client_id: oidc.clientId,
    redirect_uri: oidc.redirectUri,
    state: req.state,
    nonce: req.nonce,
    code_challenge: challengeS256(req.codeVerifier),
    code_challenge_method: "S256",
    acr_values: oidc.acrValues,
    // eSignet only re-prompts when prompt=consent is present; the demo consent
    // screen must be shown on every sign-in.
    prompt: "consent",
    ui_locales: req.locale === "en" ? "en" : "am en",
    claims_locales: req.locale === "en" ? "en" : "am en",
  };

  if (process.env.OIDC_USE_CLAIMS_PARAM !== "0") {
    params.claims = JSON.stringify(claims);
  }

  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

// ── Token exchange ───────────────────────────────────────────────────────────

export type TokenResponse = {
  access_token: string;
  id_token?: string;
  token_type?: string;
  expires_in?: number;
};

export class OidcError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "OidcError";
  }
}

export async function exchangeCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<TokenResponse> {
  const { endpoints } = await resolveEndpoints();
  const assertion = await buildClientAssertion(endpoints.token_endpoint);

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    client_id: oidc.clientId,
    client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    client_assertion: assertion,
    redirect_uri: input.redirectUri ?? oidc.redirectUri,
    code_verifier: input.codeVerifier,
  });

  const res = await fetch(endpoints.token_endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body,
    cache: "no-store",
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof payload.error === "string" ? payload.error : "token_error";
    throw new OidcError(
      `Token endpoint rejected the exchange (${code})`,
      code,
      res.status,
    );
  }
  if (typeof payload.access_token !== "string") {
    throw new OidcError("Token response missing access_token", "invalid_token", 502);
  }
  return payload as TokenResponse;
}

// ── ID token verification ────────────────────────────────────────────────────

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksUriCached: string | null = null;

async function getJwks() {
  const uri = await resolveJwksUri();
  if (!jwks || jwksUriCached !== uri) {
    jwks = createRemoteJWKSet(new URL(uri), { cooldownDuration: 30_000, cacheMaxAge: 600_000 });
    jwksUriCached = uri;
  }
  return jwks;
}

export type VerifiedIdToken = {
  sub: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
  auth_time?: number;
  acr?: string;
  nonce?: string;
  raw: Record<string, unknown>;
};

/**
 * Full OIDC Core 3.1.3.7 validation: signature via the IdP JWKS, iss, aud,
 * exp/iat with clock tolerance, plus nonce (replay), auth_time and acr.
 * eSignet puts no user claims in the ID token — identity comes from userinfo.
 */
export async function verifyIdToken(
  idToken: string,
  expected: { nonce: string; clockTolerance?: number },
): Promise<VerifiedIdToken> {
  const { endpoints } = await resolveEndpoints();
  const keySet = await getJwks();
  const issuer = endpoints.issuer ?? undefined;

  let parsed;
  try {
    parsed = await jwtVerify(idToken, keySet, {
      algorithms: ["RS256"],
      issuer,
      audience: oidc.clientId,
      clockTolerance: expected.clockTolerance ?? 60,
    });
  } catch (err) {
    throw new OidcError(
      `ID token verification failed: ${err instanceof Error ? err.message : "unknown"}`,
      "invalid_id_token",
      401,
    );
  }

  const payload = parsed.payload as Record<string, unknown>;

  if (typeof payload.nonce !== "string" || payload.nonce !== expected.nonce) {
    throw new OidcError("ID token nonce mismatch", "nonce_mismatch", 401);
  }
  if (typeof payload.auth_time !== "number") {
    throw new OidcError("ID token missing auth_time", "missing_auth_time", 401);
  }
  if (typeof payload.acr !== "string" || !payload.acr) {
    throw new OidcError("ID token missing acr", "missing_acr", 401);
  }
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new OidcError("ID token missing sub", "missing_sub", 401);
  }

  return {
    sub: payload.sub,
    iss: String(payload.iss ?? ""),
    aud: String(Array.isArray(payload.aud) ? payload.aud[0] : payload.aud ?? ""),
    exp: Number(payload.exp ?? 0),
    iat: Number(payload.iat ?? 0),
    auth_time: payload.auth_time,
    acr: payload.acr,
    nonce: payload.nonce,
    raw: payload,
  };
}

// ── Userinfo ────────────────────────────────────────────────────────────────

async function clientJwk(): Promise<JWK | null> {
  const raw = process.env.ESIGNET_CLIENT_PRIVATE_KEY;
  if (!raw) return null;
  const t = raw.trim();
  try {
    if (t.startsWith("{")) return JSON.parse(t) as JWK;
    const json = Buffer.from(t.replace(/\s/g, ""), "base64").toString("utf8");
    if (json.trim().startsWith("{")) return JSON.parse(json) as JWK;
  } catch {
    return null;
  }
  return null;
}

/**
 * eSignet userinfo responses are a signed JWT by default and may be issued as a
 * nested JWS+JWE (encrypted to the RP's key). We handle plain JSON, bare JWS
 * and nested JWE. Signature is always verified against the IdP JWKS.
 */
export async function fetchUserinfo(accessToken: string): Promise<Record<string, unknown>> {
  const { endpoints } = await resolveEndpoints();
  if (!endpoints.userinfo_endpoint) {
    throw new OidcError("No userinfo endpoint resolved", "no_userinfo", 500);
  }

  const res = await fetch(endpoints.userinfo_endpoint, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json, application/jwt" },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new OidcError(`Userinfo returned ${res.status}`, "userinfo_error", res.status);
  }

  const contentType = res.headers.get("content-type") ?? "";
  const text = (await res.text()).trim();

  if (contentType.includes("json") || !text.startsWith("eyJ")) {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new OidcError("Userinfo body was not JSON", "userinfo_malformed", 502);
    }
  }

  const keySet = await getJwks();
  const header = decodeProtectedHeader(text);
  const alg = header.alg ?? "";

  let token = text;
  if (!alg.startsWith("RS") && !alg.startsWith("PS") && !alg.startsWith("ES")) {
    // Encrypted envelope — decrypt with the RP private key, then verify inner JWS.
    const jwk = await clientJwk();
    if (!jwk) throw new OidcError("Encrypted userinfo but no RP key configured", "no_rp_key", 500);
    try {
      const { plaintext } = await compactDecrypt(text, await importJwkKey(jwk));
      token = new TextDecoder().decode(plaintext);
    } catch {
      throw new OidcError("Userinfo decryption failed", "userinfo_decrypt_failed", 401);
    }
  }

  try {
    const { payload } = await jwtVerify(token, keySet, {
      algorithms: ["RS256"],
      clockTolerance: 60,
    });
    return payload as Record<string, unknown>;
  } catch (err) {
    throw new OidcError(
      `Userinfo signature invalid: ${err instanceof Error ? err.message : "unknown"}`,
      "userinfo_invalid_signature",
      401,
    );
  }
}

async function importJwkKey(jwk: JWK) {
  const { importJWK } = await import("jose");
  const alg = jwk.alg ?? (jwk.crv ? `ECDH-ES+A256KW` : "RSA-OAEP-256");
  return importJWK(jwk, alg);
}

// ── Minimum-claims projection ────────────────────────────────────────────────

import { maskPhone, shortSub } from "@/lib/redact";

export type MinimumClaims = {
  sub_display: string;
  name?: string;
  phone_number?: string;
  locale?: string;
  zone_id?: string;
  updated_at?: string;
};

/**
 * Keep only what the service needs. Anything not listed here is dropped before
 * it is written to the session — so it can never be rendered, logged or leaked.
 */
export function projectMinimumClaims(raw: Record<string, unknown>): MinimumClaims {
  const out: MinimumClaims = { sub_display: shortSub(String(raw.sub ?? "unknown")) };

  const name = typeof raw.name === "string" ? raw.name : undefined;
  if (name) out.name = name;

  const phone = typeof raw.phone_number === "string" ? raw.phone_number : typeof raw.phone === "string" ? raw.phone : undefined;
  if (phone) out.phone_number = maskPhone(phone);

  const locale = typeof raw.locale === "string" ? raw.locale : undefined;
  if (locale) out.locale = locale;

  const zone = (raw as Record<string, unknown>).zone_id;
  if (typeof zone === "string") out.zone_id = zone;

  const updated = (raw as Record<string, unknown>).updated_at;
  if (typeof updated === "string") out.updated_at = updated;

  return out;
}
