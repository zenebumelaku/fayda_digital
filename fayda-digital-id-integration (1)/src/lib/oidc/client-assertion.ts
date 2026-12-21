import { importPKCS8, importJWK, SignJWT, type JWK, type CryptoKey } from "jose";
import { oidc } from "@/lib/oidc/config";
import { resolveEndpoints } from "@/lib/oidc/discovery";
import { createRandomString } from "@/lib/oidc/pkce";

/**
 * `private_key_jwt` client authentication (RFC 7523).
 *
 * eSignet supports exactly one token-endpoint client auth method and it is
 * `private_key_jwt` — there is no client_secret path. Required claims:
 * iss = sub = client_id, aud = token endpoint URL, exp, iat, jti.
 */

let cachedKey: { jwk: JWK; kid?: string } | null = null;

/** Decode the portal's base64-encoded JWK (or accept a raw JSON / PEM string). */
function decodeClientKey(): JWK {
  const raw = oidc.clientPrivateKey;
  if (!raw) throw new Error("ESIGNET_CLIENT_PRIVATE_KEY is not configured");

  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed) as JWK;

  // Base64-wrapped JWK, as published in the Fayda Partner Portal.
  const b64 = trimmed.replace(/\s/g, "");
  const json = Buffer.from(b64, "base64").toString("utf8");
  if (json.trim().startsWith("{")) return JSON.parse(json) as JWK;

  throw new Error("ESIGNET_CLIENT_PRIVATE_KEY is neither a JWK nor a base64 JWK");
}

async function getKey(): Promise<{ key: CryptoKey | JWK; kid?: string }> {
  if (!cachedKey) {
    const jwk = decodeClientKey();
    cachedKey = { jwk, kid: jwk.kid };
  }
  const { jwk } = cachedKey;
  if (jwk.kty === "RSA") {
    const imported = (await importJWK(jwk, "RS256")) as CryptoKey;
    return { key: imported, kid: jwk.kid };
  }
  const pem = oidc.clientPrivateKey;
  const key = await importPKCS8(pem, "RS256");
  return { key, kid: undefined };
}

/** Drop the cached signing key — used when env changes (tests, rotation). */
export function resetClientKeyCache(): void {
  cachedKey = null;
}

export async function buildClientAssertion(audience?: string): Promise<string> {
  const { key, kid } = await getKey();
  const { endpoints } = await resolveEndpoints();
  const aud = audience ?? endpoints.token_endpoint;
  const now = Math.floor(Date.now() / 1000);

  const jwt = new SignJWT({})
    .setProtectedHeader({ alg: "RS256", typ: "JWT", ...(kid ? { kid } : {}) })
    .setIssuer(oidc.clientId)
    .setSubject(oidc.clientId)
    .setAudience(aud)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .setJti(createRandomString(16));

  return jwt.sign(key);
}
