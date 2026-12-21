import { createServer, type Server } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { SignJWT, exportJWK, importJWK, jwtVerify, type JWK } from "jose";
import type { AddressInfo } from "node:net";

/**
 * In-process mock identity provider.
 *
 * It reproduces the *shape* of the eSignet sandbox — discovery document,
 * `/authorize`, `/v1/esignet/oauth/v2/token` with `private_key_jwt` client
 * authentication and PKCE, and a signed-JWT `/v1/esignet/oidc/userinfo` — so
 * the relying-party code is exercised end to end in CI without any sandbox
 * credentials and without network access.
 */

export type MockIdP = {
  baseUrl: string;
  issuer: string;
  endpoints: {
    authorization_endpoint: string;
    token_endpoint: string;
    userinfo_endpoint: string;
    jwks_uri: string;
    issuer: string;
  };
  /** RP key registered with the mock, exported as a base64 JWK for env. */
  rpPrivateKeyB64: string;
  rpPublicKeyJwk: JWK;
  idpPublicKeyJwk: JWK;
  close: () => Promise<void>;
  /** Mint an id_token directly, for negative tests. */
  mintIdToken: (overrides?: Record<string, unknown>) => Promise<string>;
  mintUserInfo: () => Promise<string>;
  /** Last authorization request the mock received (for assertions). */
  lastAuthRequest: () => Record<string, string> | null;
  /** Codes that should be rejected for a bad PKCE verifier. */
  issueCode: (opts?: { nonce?: string }) => { code: string; state: string };
};

export async function startMockIdP(): Promise<MockIdP> {
  // RP key (the "client key" a partner registers with eSignet)
  const rp = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const rpPrivateJwk = await exportJWK(rp.privateKey);
  const rpPublicJwk = await exportJWK(rp.publicKey);
  const rpPrivateKeyB64 = Buffer.from(
    JSON.stringify({ ...rpPrivateJwk, alg: "RS256", use: "sig" }),
  ).toString("base64");

  // IdP key (signs id_token and userinfo)
  const idp = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const idpPrivateJwk = await exportJWK(idp.privateKey);
  const idpPublicJwk: JWK = { ...await exportJWK(idp.publicKey), alg: "RS256", kid: "mock-idp-1" };
  const idpPrivate = await importJWK({ ...idpPrivateJwk, alg: "RS256" }, "RS256");
  const rpPrivate = await importJWK({ ...rpPrivateJwk, alg: "RS256" }, "RS256");

  const CLIENT_ID = "mock-client-0001";
  const transactions = new Map<
    string,
    { nonce: string; redirectUri: string; codeChallenge: string; exp: number }
  >();

  let lastAuth: Record<string, string> | null = null;
  let baseUrl = "";
  let server: Server;

  const issuer = () => baseUrl;

  const json = (res: import("node:http").ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: import("node:http").IncomingMessage) =>
    new Promise<string>((resolve) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => resolve(data));
    });

  async function mintIdToken(overrides: Record<string, unknown> = {}): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const exp = typeof overrides.exp === "number" ? overrides.exp : now + 300;
    return new SignJWT({
      auth_time: now,
      acr: "mosip:idp:acr:generated-code",
      at_hash: "mock-at-hash",
      nonce: "unset",
      ...(overrides as Record<string, unknown>),
    })
      .setProtectedHeader({ alg: "RS256", kid: "mock-idp-1" })
      .setIssuer(String(overrides.iss ?? issuer()))
      .setSubject(String(overrides.sub ?? "pairwise-sub-9931"))
      .setAudience(String(overrides.aud ?? CLIENT_ID))
      .setIssuedAt(now)
      .setExpirationTime(exp)
      .sign(idpPrivate);
  }

  async function mintUserInfo(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      sub: "pairwise-sub-9931",
      name: "ሰላም ገብረ መድኅን",
      phone_number: "+251911234567",
      locale: "am",
      email: "should.not@reach.the.session",
      address: { locality: "Addis Ababa" },
      birthdate: "1994-02-11",
    })
      .setProtectedHeader({ alg: "RS256", kid: "mock-idp-1" })
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(idpPrivate);
  }

  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", baseUrl);
    const path = url.pathname;

    if (path === "/.well-known/openid-configuration") {
      return json(res, 200, {
        issuer: issuer(),
        authorization_endpoint: `${baseUrl}/authorize`,
        token_endpoint: `${baseUrl}/v1/esignet/oauth/v2/token`,
        userinfo_endpoint: `${baseUrl}/v1/esignet/oidc/userinfo`,
        jwks_uri: `${baseUrl}/.well-known/jwks.json`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        scopes_supported: ["openid", "profile", "email", "phone"],
        id_token_signing_alg_values_supported: ["RS256"],
        token_endpoint_auth_methods_supported: ["private_key_jwt"],
        code_challenge_methods_supported: ["S256"],
        authorization_response_iss_parameter_supported: true,
      });
    }

    if (path === "/.well-known/jwks.json") {
      return json(res, 200, { keys: [idpPublicJwk] });
    }

    if (path === "/authorize") {
      const p = Object.fromEntries(url.searchParams.entries());
      lastAuth = p;
      const required = ["scope", "response_type", "client_id", "redirect_uri", "state", "nonce"];
      for (const k of required) {
        if (!p[k]) {
          return json(res, 400, { error: "invalid_request", error_description: `missing ${k}` });
        }
      }
      if (p.response_type !== "code") return json(res, 400, { error: "invalid_response_type" });
      if (p.code_challenge_method !== "S256") return json(res, 400, { error: "unsupported_pkce_challenge_method" });

      const code = `mockcode_${Math.random().toString(36).slice(2, 14)}`;
      transactions.set(code, {
        nonce: p.nonce,
        redirectUri: p.redirect_uri,
        codeChallenge: p.code_challenge,
        exp: Date.now() + 60_000,
      });

      const back = new URL(p.redirect_uri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", p.state);
      back.searchParams.set("iss", issuer());
      res.writeHead(302, { location: back.toString() });
      return res.end();
    }

    if (path === "/v1/esignet/oauth/v2/token" && req.method === "POST") {
      const body = new URLSearchParams(await readBody(req));

      // 1. private_key_jwt client authentication — the only method eSignet supports.
      const assertion = body.get("client_assertion") ?? "";
      if (body.get("client_assertion_type") !== "urn:ietf:params:oauth:client-assertion-type:jwt-bearer") {
        return json(res, 400, { error: "invalid_assertion_type" });
      }
      try {
        const { payload } = await jwtVerify(assertion, await importJWK(rpPublicJwk, "RS256"), {
          algorithms: ["RS256"],
        });
        if (payload.iss !== CLIENT_ID || payload.sub !== CLIENT_ID) {
          return json(res, 400, { error: "invalid_assertion" });
        }
        if (payload.aud !== `${baseUrl}/v1/esignet/oauth/v2/token`) {
          return json(res, 400, { error: "invalid_assertion" });
        }
      } catch {
        return json(res, 400, { error: "invalid_assertion" });
      }

      if (body.get("grant_type") !== "authorization_code") {
        return json(res, 400, { error: "invalid_request" });
      }

      const code = body.get("code") ?? "";
      const tx = transactions.get(code);
      if (!tx || tx.exp < Date.now()) return json(res, 400, { error: "invalid_transaction" });
      transactions.delete(code);

      if (body.get("redirect_uri") !== tx.redirectUri) {
        return json(res, 400, { error: "invalid_redirect_uri" });
      }

      // 2. PKCE
      const verifier = body.get("code_verifier") ?? "";
      const { createHash } = await import("node:crypto");
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      if (challenge !== tx.codeChallenge) {
        return json(res, 400, { error: "invalid_pkce_code_verifier", error_description: "pkce_failed" });
      }

      // 3. Issue tokens
      const now = Math.floor(Date.now() / 1000);
      const idToken = await new SignJWT({
        auth_time: now,
        acr: "mosip:idp:acr:generated-code",
        at_hash: "mock-at-hash",
        nonce: tx.nonce,
      })
        .setProtectedHeader({ alg: "RS256", kid: "mock-idp-1" })
        .setIssuer(issuer())
        .setSubject("pairwise-sub-9931")
        .setAudience(CLIENT_ID)
        .setIssuedAt(now)
        .setExpirationTime(now + 300)
        .sign(idpPrivate);

      const accessToken = await new SignJWT({ scope: "openid profile phone", client_id: CLIENT_ID })
        .setProtectedHeader({ alg: "RS256", kid: "mock-idp-1" })
        .setIssuer(issuer())
        .setSubject("pairwise-sub-9931")
        .setAudience(`${baseUrl}/v1/esignet/oidc/userinfo`)
        .setIssuedAt(now)
        .setExpirationTime(now + 300)
        .sign(idpPrivate);

      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
        pragma: "no-cache",
      });
      return res.end(
        JSON.stringify({ access_token: accessToken, id_token: idToken, token_type: "Bearer", expires_in: 300 }),
      );
    }

    if (path === "/v1/esignet/oidc/userinfo" && req.method === "GET") {
      const auth = req.headers.authorization ?? "";
      if (!auth.startsWith("Bearer ")) {
        res.writeHead(401, { "www-authenticate": "Bearer error=invalid_token" });
        return res.end();
      }
      const token = auth.slice(7);
      try {
        await jwtVerify(token, await importJWK(idpPublicJwk, "RS256"), { algorithms: ["RS256"] });
      } catch {
        res.writeHead(401, { "www-authenticate": "Bearer error=invalid_token" });
        return res.end();
      }
      const jwt = await mintUserInfo();
      res.writeHead(200, { "content-type": "application/jwt", "cache-control": "no-store" });
      return res.end(jwt);
    }

    json(res, 404, { error: "not_found", path });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    issuer: baseUrl,
    endpoints: {
      authorization_endpoint: `${baseUrl}/authorize`,
      token_endpoint: `${baseUrl}/v1/esignet/oauth/v2/token`,
      userinfo_endpoint: `${baseUrl}/v1/esignet/oidc/userinfo`,
      jwks_uri: `${baseUrl}/.well-known/jwks.json`,
      issuer: baseUrl,
    },
    rpPrivateKeyB64,
    rpPublicKeyJwk: rpPublicJwk,
    idpPublicKeyJwk: idpPublicJwk,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
    mintIdToken,
    mintUserInfo,
    lastAuthRequest: () => lastAuth,
    issueCode: ({ nonce } = {}) => {
      const code = `directcode_${Math.random().toString(36).slice(2, 14)}`;
      transactions.set(code, {
        nonce: nonce ?? "test-nonce",
        redirectUri: "http://localhost:3000/api/auth/callback",
        codeChallenge: "unused",
        exp: Date.now() + 60_000,
      });
      return { code, state: "test-state" };
    },
  };
}
