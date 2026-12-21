import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bootstrapMockRp } from "./helpers";
import {
  buildAuthorizationUrl,
  exchangeCode,
  fetchUserinfo,
  projectMinimumClaims,
  verifyIdToken,
} from "@/lib/oidc/flow";
import { createCodeVerifier, createRandomString, challengeS256, verifyChallenge } from "@/lib/oidc/pkce";

let mock: Awaited<ReturnType<typeof bootstrapMockRp>>["mock"];
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const boot = await bootstrapMockRp();
  mock = boot.mock;
  cleanup = boot.cleanup;
});

afterAll(async () => {
  await cleanup();
});

describe("PKCE (RFC 7636)", () => {
  it("produces a verifier inside the length bounds and a matching S256 challenge", () => {
    const verifier = createCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(challengeS256(verifier)).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(verifyChallenge(verifier, challengeS256(verifier))).toBe(true);
  });

  it("rejects a different verifier", () => {
    expect(verifyChallenge(createCodeVerifier(), challengeS256(createCodeVerifier()))).toBe(false);
  });
});

describe("authorization request", () => {
  it("carries state, nonce, S256 challenge and the minimum scope", async () => {
    const req = {
      state: createRandomString(32),
      nonce: createRandomString(32),
      codeVerifier: createCodeVerifier(),
      locale: "am" as const,
    };
    const url = new URL(await buildAuthorizationUrl(req));

    expect(url.origin + url.pathname).toBe(mock.endpoints.authorization_endpoint);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("mock-client-0001");
    expect(url.searchParams.get("state")).toBe(req.state);
    expect(url.searchParams.get("nonce")).toBe(req.nonce);
    expect(url.searchParams.get("code_challenge")).toBe(challengeS256(req.codeVerifier));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("prompt")).toBe("consent");

    const scope = url.searchParams.get("scope") ?? "";
    expect(scope).toContain("openid");
    expect(scope).toContain("phone");
    // email is deliberately not requested
    expect(scope).not.toContain("email");

    const claims = JSON.parse(url.searchParams.get("claims") ?? "{}") as {
      userinfo: Record<string, { essential: boolean }>;
    };
    expect(claims.userinfo.email.essential).toBe(false);
    expect(claims.userinfo.name.essential).toBe(true);
    expect(claims.userinfo.phone_number.essential).toBe(true);
  });

  it("produces a fresh state and nonce on every attempt", async () => {
    const a = await buildAuthorizationUrl({ state: "s1", nonce: "n1", codeVerifier: createCodeVerifier() });
    const b = await buildAuthorizationUrl({ state: "s2", nonce: "n2", codeVerifier: createCodeVerifier() });
    expect(a).not.toBe(b);
  });
});

describe("full authorization-code flow against the mock IdP", () => {
  it("completes end to end and yields only the minimum claims", async () => {
    const pending = {
      state: createRandomString(32),
      nonce: createRandomString(32),
      codeVerifier: createCodeVerifier(),
    };

    const authUrl = await buildAuthorizationUrl(pending);

    // Browser hop: authorize → 302 back to the registered redirect_uri.
    const hop = await fetch(authUrl, { redirect: "manual" });
    expect(hop.status).toBe(302);
    expect(mock.lastAuthRequest()?.code_challenge).toBe(challengeS256(pending.codeVerifier));
    const callback = new URL(hop.headers.get("location") ?? "");
    expect(callback.pathname).toBe("/api/auth/callback");

    const code = callback.searchParams.get("code");
    const state = callback.searchParams.get("state");
    const iss = callback.searchParams.get("iss");
    expect(code).toBeTruthy();
    expect(state).toBe(pending.state);
    expect(iss).toBe(mock.issuer);

    // Back-channel: code + PKCE verifier → tokens.
    const tokens = await exchangeCode({ code: code as string, codeVerifier: pending.codeVerifier });
    expect(tokens.access_token).toBeTruthy();
    expect(tokens.id_token).toBeTruthy();

    // ID token: signature, iss, aud, exp, nonce, auth_time, acr.
    const idToken = await verifyIdToken(tokens.id_token as string, { nonce: pending.nonce });
    expect(idToken.sub).toBe("pairwise-sub-9931");
    expect(idToken.iss).toBe(mock.issuer);
    expect(idToken.acr).toBe("mosip:idp:acr:generated-code");
    expect(idToken.auth_time).toBeGreaterThan(0);

    // Userinfo: the only place user claims live.
    const raw = await fetchUserinfo(tokens.access_token);
    expect(raw.name).toBeTruthy();
    expect(raw.phone_number).toBe("+251911234567");

    const claims = projectMinimumClaims(raw);
    expect(claims.name).toBe("ሰላም ገብረ መድኅን");
    expect(claims.phone_number).toBe("+251 **** 567");
    expect(claims.sub_display).toBe("pairwi…9931");
    // Everything else is dropped at the projection boundary.
    expect(Object.keys(claims).sort()).toEqual(
      ["locale", "name", "phone_number", "sub_display"].sort(),
    );
    expect(JSON.stringify(claims)).not.toContain("should.not@reach.the.session");
    expect(JSON.stringify(claims)).not.toContain("Addis Ababa");
    expect(JSON.stringify(claims)).not.toContain("1994-02-11");
  });

  it("is replayable with a different nonce producing a different transaction", async () => {
    const a = await buildAuthorizationUrl({ state: "s", nonce: "n1", codeVerifier: createCodeVerifier() });
    const b = await buildAuthorizationUrl({ state: "s", nonce: "n2", codeVerifier: createCodeVerifier() });
    expect(new URL(a).searchParams.get("nonce")).toBe("n1");
    expect(new URL(b).searchParams.get("nonce")).toBe("n2");
  });
});
