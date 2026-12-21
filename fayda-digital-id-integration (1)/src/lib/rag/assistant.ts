import {
  bestScore,
  detectLocale,
  ESCALATION_THRESHOLD,
  retrieve,
  wantsHuman,
  type Hit,
  type Lang,
} from "@/lib/rag/retriever";
import type { createTicket as createTicketFn } from "@/lib/tickets";

export type AssistantResult = {
  locale: Lang;
  reply: string;
  replySecondary?: string;
  hits: Hit[];
  escalated: boolean;
  ticketRef?: string;
  ticketReason?: "no_match" | "explicit_human" | "low_confidence";
};

const LOW_CONFIDENCE_MARGIN = 0.6;

/**
 * Answer from the corpus, or hand off to the back office.
 *
 * Escalation happens when (a) the user explicitly asks for a person, (b) the
 * best BM25 score is under the configured threshold, or (c) the top two hits
 * are nearly tied and neither clears the threshold with margin — that last case
 * is the classic "the retriever is guessing" signal.
 */
export type AssistantDeps = {
  createTicket: typeof createTicketFn;
};

/**
 * Default wiring is a *lazy* import so that importing the assistant (for the
 * retriever, for a unit test) does not open a database connection. Tests pass
 * an in-memory fake instead, which is what keeps CI free of Postgres.
 */
const defaultDeps: AssistantDeps = {
  createTicket: async (input) => {
    const { createTicket } = await import("@/lib/tickets");
    return createTicket(input);
  },
};

export async function askAssistant(
  input: {
    message: string;
    locale?: Lang;
    requesterSub?: string | null;
  },
  deps: AssistantDeps = defaultDeps,
): Promise<AssistantResult> {
  const locale = input.locale ?? detectLocale(input.message);
  const hits = retrieve(input.message, { k: 4, lang: undefined });
  const score = bestScore(hits);

  const explicitHuman = wantsHuman(input.message, locale);
  const tooLow = score < ESCALATION_THRESHOLD;
  const ambiguous =
    hits.length >= 2 && hits[0].score - hits[1].score < LOW_CONFIDENCE_MARGIN && score < ESCALATION_THRESHOLD * 1.4;

  if (explicitHuman || tooLow || ambiguous) {
    const reason = explicitHuman ? "explicit_human" : tooLow ? "no_match" : "low_confidence";
    const ticket = await deps.createTicket({
      subject: subjectFor(reason, locale),
      body: bodyFor(reason, locale, input.message, hits),
      locale,
      category: reason === "explicit_human" ? "human-handoff" : "unanswered-question",
      requesterSub: input.requesterSub ?? null,
      priority: reason === "explicit_human" ? "high" : "normal",
    });
    return {
      locale,
      reply: handoffReply(reason, locale, ticket.ref),
      hits,
      escalated: true,
      ticketRef: ticket.ref,
      ticketReason: reason,
    };
  }

  const top = hits[0];
  return {
    locale,
    reply: composeAnswer(top, locale, hits),
    replySecondary: composeAnswer(hits[1] ?? top, locale === "am" ? "en" : "am", []),
    hits,
    escalated: false,
  };
}

function composeAnswer(hit: Hit, locale: Lang, others: Hit[]): string {
  const steps = hit.doc.steps[locale] ?? [];
  const lines: string[] = [];
  lines.push(`${hit.doc.title[locale]}`);
  lines.push("");
  lines.push(hit.snippet);
  if (steps.length) {
    lines.push("");
    lines.push(locale === "am" ? "ደረጃዎች:" : "Steps:");
    steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  }
  lines.push("");
  lines.push(locale === "am" ? "መምረጃ:" : "Source:");
  lines.push(`[${hit.doc.id}] ${hit.doc.category}`);
  if (others.length > 1) {
    const more = others.slice(1, 3).map((h) => `${h.doc.id} ${h.doc.title[locale]}`).join(" · ");
    lines.push(locale === "am" ? `ተጨማሪ: ${more}` : `Also: ${more}`);
  }
  return lines.join("\n");
}

function subjectFor(reason: string, locale: Lang): string {
  if (locale === "am") {
    return reason === "explicit_human"
      ? "ደንቢ ለማገናኘት ጥያቄ"
      : "መልስ ያልተገኘ ጥያቄ";
  }
  return reason === "explicit_human" ? "Request to speak to a person" : "Question with no corpus match";
}

function bodyFor(reason: string, locale: Lang, message: string, hits: Hit[]): string {
  const header =
    locale === "am"
      ? "ተጠያቂነት: ቡት መልስ ሊሰጥ አልቻለም።"
      : "Context: the guide could not answer this from the FAQ corpus.";
  const candidates = hits
    .slice(0, 3)
    .map((h) => `- ${h.doc.id} (${h.score.toFixed(2)}) ${h.doc.title[h.lang]}`)
    .join("\n");
  const ask =
    locale === "am"
      ? "ጥያቄው:"
      : "Question:";
  // `message` is redacted on write by createTicket().
  return [header, `${ask} ${message}`, "", locale === "am" ? "በቅርብ ያገኙት:" : "Nearest matches:", candidates || "(none)"].join("\n");
}

function handoffReply(reason: string, locale: Lang, ref: string): string {
  if (locale === "am") {
    const head =
      reason === "explicit_human"
        ? "በሰው ጋር ለመገናኘት ትኩረታችን አለ።"
        : "ይህን ጥያቄ በማህደረ ጥያቄዎች ውስጥ አላገኘም።";
    return [
      head,
      "",
      `የአገልግሎት ትኩረት ተከፍቷል። የትኩረት ቁጥር: ${ref}`,
      "በ24 ሰዓት ውስጥ በኢሜይል ወይም በስልክ ይመልሱልዎታል።",
      "ለድንገተኛ ጥያቄዎች: የፋይዳ ድጋፍ ማዕከል — 8377 ወይም api_support@id.et",
    ].join("\n");
  }
  const head =
    reason === "explicit_human"
      ? "Connecting you to a person."
      : "I could not find this in the FAQ corpus.";
  return [
    head,
    "",
    `A ticket has been opened in the back-office queue. Reference: ${ref}`,
    "An agent replies within 24 hours by email or phone.",
    "For urgent issues: Fayda support line 8377 or api_support@id.et",
  ].join("\n");
}

export { ESCALATION_THRESHOLD };
