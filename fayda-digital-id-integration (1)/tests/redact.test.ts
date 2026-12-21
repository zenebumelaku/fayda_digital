import { describe, expect, it } from "vitest";
import { fingerprint, maskPhone, redact, redactString, shortSub } from "@/lib/redact";

describe("redactString", () => {
  it("strips email addresses", () => {
    expect(redactString("write to alemu@example.et now")).toBe("write to [email] now");
  });

  it("strips phone numbers", () => {
    expect(redactString("call +251 911 234 567 today")).toBe("call [phone] today");
  });

  it("strips long digit runs (FAN / FIN / OTP)", () => {
    expect(redactString("fan 3078213602903794")).toBe("fan [number]");
    expect(redactString("otp 111111")).toBe("otp [number]");
  });

  it("strips JWTs and bearer tokens", () => {
    const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef";
    expect(redactString(`Authorization: Bearer ${jwt}`)).toBe("Authorization: Bearer [redacted]");
    expect(redactString(`token ${jwt}`)).toContain("[jwt]");
  });
});

describe("redact (object)", () => {
  it("drops blocked keys regardless of value shape", () => {
    const out = redact({
      name: "ሰላም ገብረ መድኅን",
      phone_number: "+251911234567",
      email: "a@b.et",
      sub: "pairwise-sub-9931",
      access_token: "eyJ.eyJ.eyJ",
      code: "abc",
      locale: "am",
      score: 4.2,
    }) as Record<string, unknown>;

    expect(out.name).toBe("[redacted]");
    expect(out.phone_number).toBe("[redacted]");
    expect(out.email).toBe("[redacted]");
    expect(out.sub).toBe("[redacted]");
    expect(out.access_token).toBe("[redacted]");
    expect(out.code).toBe("[redacted]");
    expect(out.locale).toBe("am");
    expect(out.score).toBe(4.2);
  });

  it("redacts free text nested inside detail objects", () => {
    const out = redact({ question: "reach me at alemu@example.et or 0911234567" }) as {
      question: string;
    };
    expect(out.question).not.toContain("alemu@example.et");
    expect(out.question).not.toContain("0911234567");
  });

  it("never throws on cycles or deep nesting", () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: "deep" } } } } } } } };
    expect(() => redact(deep)).not.toThrow();
  });
});

describe("masking helpers", () => {
  it("masks an Ethiopian mobile number to prefix + last three", () => {
    expect(maskPhone("+251911234567")).toBe("+251 **** 567");
    expect(maskPhone("0911234567")).toBe("+09 **** 567");
  });

  it("never returns the full number", () => {
    const masked = maskPhone("+251911234567");
    expect(masked).not.toContain("911234567");
    expect(masked).not.toContain("251911");
  });

  it("shortens a pairwise subject without exposing it in full", () => {
    const short = shortSub("pairwise-sub-9931");
    expect(short).toBe("pairwi…9931");
    expect(short).not.toBe("pairwise-sub-9931");
  });

  it("fingerprints deterministically and non-reversibly", () => {
    expect(fingerprint("abc")).toBe(fingerprint("abc"));
    expect(fingerprint("abc")).not.toBe(fingerprint("abd"));
    expect(fingerprint("abc")).toMatch(/^fp_[0-9a-f]{16}$/);
    expect(fingerprint("abc")).not.toContain("abc");
  });
});
