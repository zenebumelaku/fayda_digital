import { DISCOVERY_PATHS, JWKS_PATHS, oidc, SANDBOX_ENDPOINTS, type OidcEndpoints } from "@/lib/oidc/config";

type Discovery = {
  endpoints: OidcEndpoints;
  source: "discovery" | "static-sandbox" | "static-env";
  discoveredAt: number;
};

let cached: Discovery | null = null;
const TTL_MS = 10 * 60 * 1000;

async function getJson(url: string, timeoutMs = 3500): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const str = (v: unknown, fallback: string) => (typeof v === "string" && v ? v : fallback);
const strOpt = (v: unknown, fallback?: string) =>
  typeof v === "string" && v ? v : fallback;

/**
 * Resolve endpoints. Order of trust:
 *   1. Explicit env overrides (always win — operator controlled).
 *   2. Live discovery document from the IdP (eSignet's own guidance: never
 *      hardcode the authorize/token/userinfo URLs).
 *   3. The sandbox endpoints published on the Fayda Partner Portal.
 *
 * Failure to reach discovery is not fatal: the portal values are published and
 * verified, so we fall back to them rather than inventing a path.
 */
export async function resolveEndpoints(): Promise<Discovery> {
  if (cached && Date.now() - cached.discoveredAt < TTL_MS) return cached;

  const envAuth = process.env.ESIGNET_AUTHORIZATION_ENDPOINT;
  const envToken = process.env.ESIGNET_TOKEN_ENDPOINT;
  const envUserinfo = process.env.ESIGNET_USERINFO_ENDPOINT;
  const envJwks = process.env.ESIGNET_JWKS_URI;

  if (envAuth && envToken) {
    cached = {
      endpoints: {
        authorization_endpoint: envAuth,
        token_endpoint: envToken,
        userinfo_endpoint: envUserinfo || undefined,
        jwks_uri: envJwks || undefined,
        issuer: process.env.ESIGNET_ISSUER || undefined,
      },
      source: "static-env",
      discoveredAt: Date.now(),
    };
    return cached;
  }

  const candidates = oidc.discoveryUrl
    ? [oidc.discoveryUrl]
    : DISCOVERY_PATHS.map((p) => `${oidc.baseUrl}${p}`);

  for (const url of candidates) {
    const doc = await getJson(url);
    if (!doc) continue;
    const endpoints: OidcEndpoints = {
      authorization_endpoint: str(doc.authorization_endpoint, SANDBOX_ENDPOINTS.authorization_endpoint),
      token_endpoint: str(doc.token_endpoint, SANDBOX_ENDPOINTS.token_endpoint),
      userinfo_endpoint: strOpt(doc.userinfo_endpoint, SANDBOX_ENDPOINTS.userinfo_endpoint),
      jwks_uri: strOpt(doc.jwks_uri, SANDBOX_ENDPOINTS.jwks_uri),
      issuer: strOpt(doc.issuer, SANDBOX_ENDPOINTS.issuer),
    };
    if (endpoints.authorization_endpoint && endpoints.token_endpoint) {
      cached = { endpoints, source: "discovery", discoveredAt: Date.now() };
      return cached;
    }
  }

  cached = { endpoints: { ...SANDBOX_ENDPOINTS }, source: "static-sandbox", discoveredAt: Date.now() };
  return cached;
}

/** Resolve the JWKS URI, trying the discovery value then the known eSignet paths. */
export async function resolveJwksUri(): Promise<string> {
  const { endpoints } = await resolveEndpoints();
  if (endpoints.jwks_uri) return endpoints.jwks_uri;
  for (const p of JWKS_PATHS) {
    const url = `${oidc.baseUrl}${p}`;
    const doc = await getJson(url, 2500);
    if (doc && Array.isArray(doc.keys)) return url;
  }
  return `${oidc.baseUrl}${JWKS_PATHS[0]}`;
}

export function resetDiscoveryCache(): void {
  cached = null;
}
