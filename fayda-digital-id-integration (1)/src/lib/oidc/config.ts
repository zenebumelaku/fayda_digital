/**
 * OIDC configuration for the Fayda / eSignet demo relying party.
 *
 * Nothing here is a secret. Secrets live in env only (see `.env.example`).
 *
 * ── Verified against source ────────────────────────────────────────────────
 * Endpoints below are transcribed from the Fayda Partner Portal "Sandbox
 * Testing Credentials" block (partner.fayda.et/docs) for Test Client 1.
 * Behavioural requirements (private_key_jwt only, id_token claim set, pairwise
 * `sub`, JWKS at /.well-known/jwks.json, S256-only PKCE, prompt=consent) are
 * taken from docs.esignet.io — see docs/unverified.md for the full ledger.
 */

export type OidcEndpoints = {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
  issuer?: string;
  end_session_endpoint?: string;
};

/** Verified sandbox authorization endpoint. */
export const SANDBOX_ENDPOINTS: OidcEndpoints = {
  authorization_endpoint: "https://esignet.ida.fayda.et/authorize",
  token_endpoint: "https://esignet.ida.fayda.et/v1/esignet/oauth/v2/token",
  userinfo_endpoint: "https://esignet.ida.fayda.et/v1/esignet/oidc/userinfo",
  jwks_uri: "https://esignet.ida.fayda.et/.well-known/jwks.json",
  issuer: "https://esignet.ida.fayda.et",
};

/**
 * Discovery document paths to probe, in order. The exact path differs between
 * the Go (eSignet 2.x) and Java (1.x) deployments, which is why this is a list
 * rather than a single constant — see docs/unverified.md item U-3.
 */
export const DISCOVERY_PATHS = [
  "/.well-known/openid-configuration",
  "/v1/esignet/oidc/.well-known/openid-configuration",
] as const;

export const JWKS_PATHS = [
  "/.well-known/jwks.json",
  "/v1/esignet/oauth/.well-known/jwks.json",
] as const;

const env = (k: string, fallback = "") => process.env[k] ?? fallback;

export const oidc = {
  get baseUrl(): string {
    return env("ESIGNET_BASE_URL", "https://esignet.ida.fayda.et").replace(/\/$/, "");
  },
  /** Optional explicit discovery URL — wins over probing when set. */
  get discoveryUrl(): string {
    return env("ESIGNET_DISCOVERY_URL");
  },
  get clientId(): string {
    return env("ESIGNET_CLIENT_ID");
  },
  /**
   * Base64-encoded RSA JWK (PKCS#8/JWK as published by the portal).
   * Used for `private_key_jwt` client authentication — the only token-endpoint
   * client auth method eSignet supports.
   */
  get clientPrivateKey(): string {
    return env("ESIGNET_CLIENT_PRIVATE_KEY");
  },
  get redirectUri(): string {
    return env(
      "OIDC_REDIRECT_URI",
      `${env("APP_BASE_URL", "http://localhost:3000")}/api/auth/callback`,
    );
  },
  get appBaseUrl(): string {
    return env("APP_BASE_URL", "http://localhost:3000").replace(/\/$/, "");
  },
  /**
   * Minimum-claims policy. `email` is deliberately NOT requested: the demo
   * service does not need it, and not asking is stronger than asking and
   * discarding.
   */
  get scopes(): string[] {
    return ["openid", "profile", "phone"];
  },
  /** ACR values offered by eSignet. OTP is the sandbox default. */
  get acrValues(): string {
    return env("OIDC_ACR_VALUES", "mosip:idp:acr:generated-code");
  },
  get sessionTtlSeconds(): number {
    return Number(env("SESSION_TTL_SECONDS", String(60 * 30)));
  },
  get cookieName(): string {
    return env("SESSION_COOKIE", "fayda_rp_session");
  },
  get cookieSecure(): boolean {
    return env("APP_BASE_URL", "").startsWith("https://");
  },
};

/** True when the app is configured to talk to a mock IdP (tests / local dev). */
export function isMockMode(): boolean {
  return process.env.OIDC_MOCK === "1" || process.env.OIDC_MOCK === "true";
}
