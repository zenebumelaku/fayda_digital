import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { exportJWK, SignJWT } from "jose";
import { bootstrapMockRp } from "./helpers";
import { exchangeCode, fetchUserinfo, OidcError, verifyIdToken } from "@/lib/oidc/flow";
import { resetClientKeyCache } from "@/lib/oidc/client-assertion";
import { createCodeVerifier, createRandomString } from "@/lib/oidc/pkce";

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

const expectOidcError = async (fn: () => Promise<unknown>, code: string) => {
  await expect(fn()).rejects.toSatisfy((e: unknown) => e instanceof OidcError && e.code === code);
};

describe("state / nonce validation", () => {
  it("rejects an id_token whose nonce does not match the request", async () => {
    const good = await mock.mintIdToken({ nonce: "expected-nonce" });
    await expectOidcError(
      () => verifyIdToken(good, { nonce: "attacker-nonce" }),
      "nonce_mismatch",
    );
  });
});

describe("token signature and audience validation", () => {
  it("rejects an id_token issued for a different audience", async () => {
    const token = await mock.mintIdToken({ aud: "some-other-relying-party", nonce: "n" });
    await expect(() => verifyIdToken(token, { nonce: "n" })).rejects.toBeInstanceOf(OidcError);
  });

  it("rejects an expired id_token", async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    const token = await mock.mintIdToken({ nonce: "n", exp: past });
    await expect(() => verifyIdToken(token, { nonce: "n" })).rejects.toBeInstanceOf(OidcError);
  });

  it("rejects a token signed by a key the IdP does not publish", async () => {
    const rogue = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const rogueJwk = await exportJWK(rogue.privateKey);
    const { importJWK } = await import("jose");
    const key = await importJWK({ ...rogueJwk, alg: "RS256" }, "RS256");
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({
      auth_time: now,
      acr: "mosip:idp:acr:generated-code",
      nonce: "n",
    })
      .setProtectedHeader({ alg: "RS256", kid: "rogue" })
      .setIssuer(mock.issuer)
      .setSubject("pairwise-sub-9931")
      .setAudience("mock-client-0001")
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(key);

    await expect(() => verifyIdToken(token, { nonce: "n" })).rejects.toBeInstanceOf(OidcError);
  });
});

describe("PKCE enforcement at the token endpoint", () => {
  it("rejects a code exchanged with the wrong verifier", async () => {
    const authUrl = new URL(mock.endpoints.authorization_endpoint);
    const verifier = createCodeVerifier();
    const { createHash } = await import("node:crypto");
    for (const [k, v] of Object.entries({
      scope: "openid profile",
      response_type: "code",
      client_id: "mock-client-0001",
      redirect_uri: "http://localhost:3000/api/auth/callback",
      state: createRandomString(16),
      nonce: createRandomString(16),
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    })) {
      authUrl.searchParams.set(k, v);
    }

    const hop = await fetch(authUrl.toString(), { redirect: "manual" });
    const code = new URL(hop.headers.get("location") ?? "").searchParams.get("code");

    await expectOidcError(
      () => exchangeCode({ code: code as string, codeVerifier: createCodeVerifier() }),
      "invalid_pkce_code_verifier",
    );
  });

  it("rejects client authentication signed with the wrong key", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = await exportJWK(other.privateKey);
    process.env.ESIGNET_CLIENT_PRIVATE_KEY = Buffer.from(
      JSON.stringify({ ...jwk, alg: "RS256" }),
    ).toString("base64");
    resetClientKeyCache();

    try {
      await expectOidcError(
        () => exchangeCode({ code: "whatever", codeVerifier: createCodeVerifier() }),
        "invalid_assertion",
      );
    } finally {
      process.env.ESIGNET_CLIENT_PRIVATE_KEY = mock.rpPrivateKeyB64;
      resetClientKeyCache();
    }
  });
});

describe("userinfo", () => {
  it("rejects a bearer token the IdP never issued", async () => {
    const now = Math.floor(Date.now() / 1000);
    const { importJWK } = await import("jose");
    const rogue = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const key = await importJWK({ ...(await exportJWK(rogue.privateKey)), alg: "RS256" }, "RS256");
    const fake = await new SignJWT({ scope: "openid" })
      .setProtectedHeader({ alg: "RS256", kid: "rogue" })
      .setIssuer(mock.issuer)
      .setSubject("pairwise-sub-9931")
      .setAudience(mock.endpoints.userinfo_endpoint)
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(key);

    // The IdP rejects an unrecognised bearer with 401 before we ever verify a
    // signature; our own signature check is exercised by the happy path.
    await expectOidcError(() => fetchUserinfo(fake), "userinfo_error");

    // A structurally invalid bearer never reaches the IdP's own validation.
    await expectOidcError(() => fetchUserinfo("not-a-jwt"), "userinfo_error");
  });
});
