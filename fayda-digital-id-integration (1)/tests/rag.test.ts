import { describe, expect, it } from "vitest";
import {
  detectLocale,
  retrieve,
  wantsHuman,
  ESCALATION_THRESHOLD,
} from "@/lib/rag/retriever";
import { askAssistant } from "@/lib/rag/assistant";
import type { CreateTicketInput } from "@/lib/tickets";

/** In-memory stand-in so escalation is testable without a database. */
function fakeTickets(store: CreateTicketInput[]) {
  return async (input: CreateTicketInput) => {
    store.push(input);
    return {
      id: store.length,
      ref: `TK-2026-${String(store.length).padStart(4, "0")}`,
      status: "open",
      priority: input.priority ?? "normal",
      locale: input.locale,
      category: input.category ?? "general",
      subject: input.subject,
      body: input.body,
      requesterFp: null,
      assignee: null,
      resolution: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never;
  };
}

describe("language detection", () => {
  it("detects Amharic and English", () => {
    expect(detectLocale("የፋይዳ መታወቂያ")).toBe("am");
    expect(detectLocale("how do I enrol?")).toBe("en");
    expect(detectLocale("OTP አልደረሰኝም")).toBe("am");
  });
});

describe("retrieval", () => {
  it("finds the OTP article for an Amharic question", () => {
    const hits = retrieve("OTP መልእክት አልደረሰኝም", { lang: "am" });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.doc.id).toBe("faq-002");
    expect(hits[0]!.score).toBeGreaterThan(ESCALATION_THRESHOLD);
  });

  it("finds the same article for the English equivalent", () => {
    const hits = retrieve("I did not receive the OTP code", { lang: "en" });
    expect(hits[0]!.doc.id).toBe("faq-002");
    expect(hits[0]!.score).toBeGreaterThan(ESCALATION_THRESHOLD);
  });

  it("answers the enrolment question and returns numbered steps", () => {
    const hits = retrieve("how do I enrol for a Fayda ID", { lang: "en" });
    expect(hits[0]!.doc.id).toBe("faq-001");
    expect(hits[0]!.doc.steps.en.length).toBeGreaterThan(3);
  });

  it("returns nothing for out-of-corpus noise", () => {
    const hits = retrieve("xyzzy plugh quantum blockchain zeppelin", { lang: "en" });
    expect(hits.length).toBe(0);
  });
});

describe("escalation detection", () => {
  it("recognises an explicit request for a person in both languages", () => {
    expect(wantsHuman("I want to talk to a person", "en")).toBe(true);
    expect(wantsHuman("ሰው ጋር እንድነጋገር እፈልጋለሁ", "am")).toBe(true);
    expect(wantsHuman("how do I enrol", "en")).toBe(false);
  });
});

describe("assistant", () => {
  it("answers from the corpus without opening a ticket", async () => {
    const store: CreateTicketInput[] = [];
    const res = await askAssistant(
      { message: "I did not receive the OTP", locale: "en" },
      { createTicket: fakeTickets(store) },
    );
    expect(res.escalated).toBe(false);
    expect(res.ticketRef).toBeUndefined();
    expect(res.reply).toContain("faq-002");
    expect(res.reply).toContain("Steps:");
    expect(store.length).toBe(0);
  });

  it("opens a ticket when the corpus has no answer", async () => {
    const store: CreateTicketInput[] = [];
    const res = await askAssistant(
      { message: "quantum blockchain zeppelin xyzzy plugh", locale: "en" },
      { createTicket: fakeTickets(store) },
    );
    expect(res.escalated).toBe(true);
    expect(res.ticketRef).toMatch(/^TK-\d{4}-\d{4}$/);
    expect(store.length).toBe(1);
    expect(store[0]!.locale).toBe("en");
  });

  it("opens a ticket when the user asks for a person, in Amharic", async () => {
    const store: CreateTicketInput[] = [];
    const res = await askAssistant(
      { message: "ሰው ጋር እንድነጋገር እፈልጋለሁ", locale: "am" },
      { createTicket: fakeTickets(store) },
    );
    expect(res.escalated).toBe(true);
    expect(res.ticketReason).toBe("explicit_human");
    expect(store[0]!.locale).toBe("am");
    expect(res.reply).toContain(res.ticketRef as string);
  });

  it("never puts the raw question into the reply when escalating", async () => {
    const store: CreateTicketInput[] = [];
    const res = await askAssistant(
      { message: "my phone number is +251911234567 help", locale: "en" },
      { createTicket: fakeTickets(store) },
    );
    // Whether or not it escalates, the reply must not echo a phone number.
    expect(res.reply).not.toContain("+251911234567");
  });
});
