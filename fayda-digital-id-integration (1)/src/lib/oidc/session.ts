import { cookies } from "next/headers";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { oidc } from "@/lib/oidc/config";
import { createRandomString } from "@/lib/oidc/pkce";
import type { MinimumClaims } from "@/lib/oidc/flow";

/**
 * Server-side session.
 *
 * The browser receives only an opaque, HttpOnly, SameSite=Lax cookie. No ID
 * token, access token or code verifier is ever written to client storage —
 * this is the storage model eSignet's RP guidance asks for.
 */

export type PendingAuth = { state: string; nonce: string; codeVerifier: string };
export type Stage = "pending" | "awaiting_consent" | "active";

export async function createPendingAuth(): Promise<PendingAuth> {
  const pending: PendingAuth = {
    state: createRandomString(32),
    nonce: createRandomString(32),
    codeVerifier: createRandomString(48),
  };
  await db.insert(sessions).values({
    id: `p_${pending.state}`,
    state: pending.state,
    nonce: pending.nonce,
    codeVerifier: pending.codeVerifier,
    stage: "pending",
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return pending;
}

/** Single-use: the pending row is deleted as soon as the callback reads it. */
export async function consumePendingAuth(state: string): Promise<PendingAuth | null> {
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, `p_${state}`), eq(sessions.stage, "pending"), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  await db.delete(sessions).where(eq(sessions.id, row.id));
  return { state: row.state, nonce: row.nonce, codeVerifier: row.codeVerifier };
}

/** Create the record the consent screen reads. Cookie is NOT set yet. */
export async function createConsentRecord(input: {
  subFp: string;
  claims: MinimumClaims;
  acr: string;
  authTime: Date;
}): Promise<string> {
  const id = `c_${createRandomString(24)}`;
  await db.insert(sessions).values({
    id,
    state: "",
    nonce: "",
    codeVerifier: "",
    stage: "awaiting_consent",
    claims: input.claims as unknown as Record<string, string>,
    subFp: input.subFp,
    acr: input.acr,
    authTime: input.authTime,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return id;
}

export async function readConsentRecord(id: string): Promise<{
  claims: MinimumClaims;
  subFp: string | null;
  acr: string | null;
} | null> {
  if (!id.startsWith("c_")) return null;
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.stage, "awaiting_consent"), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    claims: (row.claims ?? {}) as unknown as MinimumClaims,
    subFp: row.subFp,
    acr: row.acr,
  };
}

/** Grant: promote the record to an active session and issue the cookie. */
export async function approveConsent(id: string): Promise<boolean> {
  const rows = await db
    .update(sessions)
    .set({ stage: "active", expiresAt: new Date(Date.now() + oidc.sessionTtlSeconds * 1000) })
    .where(and(eq(sessions.id, id), eq(sessions.stage, "awaiting_consent"), gt(sessions.expiresAt, new Date())))
    .returning({ id: sessions.id });
  if (!rows.length) return false;
  await setSessionCookie(id);
  return true;
}

/** Deny: destroy the record outright, nothing is retained. */
export async function denyConsent(id: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, id));
}

export async function setSessionCookie(id: string): Promise<void> {
  const jar = await cookies();
  jar.set(oidc.cookieName, id, {
    httpOnly: true,
    secure: oidc.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge: oidc.sessionTtlSeconds,
  });
}

export type ActiveSession = {
  id: string;
  claims: MinimumClaims;
  subFp: string | null;
  acr: string | null;
  authTime: Date | null;
};

export async function readSession(): Promise<ActiveSession | null> {
  const jar = await cookies();
  const id = jar.get(oidc.cookieName)?.value;
  if (!id) return null;

  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.stage, "active"), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    claims: (row.claims ?? {}) as unknown as MinimumClaims,
    subFp: row.subFp,
    acr: row.acr,
    authTime: row.authTime,
  };
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const id = jar.get(oidc.cookieName)?.value;
  if (id) {
    await db.delete(sessions).where(eq(sessions.id, id));
    jar.delete(oidc.cookieName);
  }
}
