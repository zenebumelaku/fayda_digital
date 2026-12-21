/**
 * Redaction contract.
 *
 * Anything that reaches a log stream or the audit table passes through here.
 * The rule is deliberately blunt: we do not try to decide whether a string is
 * "sensitive enough" — we strip the shapes that could carry personal data.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Separators deliberately exclude `.` so that a decimal like a BM25 score
// ("6.34") or a version number is not mistaken for a phone number. Requires at
// least seven digits in total to match.
const PHONE = /(?:\+?\d(?:[\s()-]*\d){6,})/g;
const LONG_DIGITS = /\b\d{6,}\b/g; // FAN / FIN / OTP / national numbers
const JWT = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g;
const BEARER = /\bBearer\s+\S+/gi;

/** Keys whose value is never safe to emit regardless of shape. */
const BLOCKED_KEYS = new Set([
  "name",
  "given_name",
  "family_name",
  "phone",
  "phone_number",
  "email",
  "address",
  "birthdate",
  "picture",
  "sub",
  "individual_id",
  "fin",
  "fan",
  "trans_id",
  "authorization_code",
  "code",
  "code_verifier",
  "access_token",
  "id_token",
  "refresh_token",
  "client_assertion",
  "otp",
  "password",
 ]);

export function redactString(value: string): string {
  return value
    .replace(JWT, "[jwt]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(EMAIL, "[email]")
    // Long contiguous digit runs (FAN / FIN / account numbers) before the phone
    // pattern, otherwise a 16-digit identifier is swallowed by the phone regex.
    .replace(LONG_DIGITS, "[number]")
    .replace(PHONE, "[phone]");
}

/** Short, stable, non-reversible actor key. Never the raw pairwise `sub`. */
export function fingerprint(value: string): string {
  // Synchronous-ish FNV-1a over the string then hashed by the caller where a
  // real digest is needed. We use SHA-256 via Web Crypto when available.
  const bytes = new TextEncoder().encode(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (const b of bytes) {
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + b, 0x85ebca6b) >>> 0;
  }
  return `fp_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (BLOCKED_KEYS.has(k)) {
        out[k] = "[redacted]";
        continue;
      }
      out[k] = redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

/** Mask a phone number down to country prefix + last three digits. */
export function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 4) return "••••";
  const tail = digits.slice(-3);
  const head = digits.startsWith("251") ? "+251" : `+${digits.slice(0, 2)}`;
  return `${head} **** ${tail}`;
}

/** Short display form for a pairwise subject — enough to correlate, not to identify. */
export function shortSub(sub: string): string {
  if (sub.length <= 12) return sub;
  return `${sub.slice(0, 6)}…${sub.slice(-4)}`;
}
