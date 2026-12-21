import { createHash, randomBytes } from "node:crypto";

/** RFC 7636 §4.1 — 43–128 chars from the unreserved set. */
export function createCodeVerifier(): string {
  return base64Url(randomBytes(48)); // 64 chars
}

/** S256 is the only method eSignet accepts (`code_challenge_method: const S256`). */
export function challengeS256(verifier: string): string {
  return base64Url(createHash("sha256").update(verifier).digest());
}

export function verifyChallenge(verifier: string, challenge: string): boolean {
  const a = Buffer.from(challengeS256(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && a.equals(b);
}

export function createRandomString(bytes = 32): string {
  return base64Url(randomBytes(bytes));
}

function base64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sha256Base64Url(input: string): string {
  return base64Url(createHash("sha256").update(input).digest());
}
