"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { documents } from "@/lib/rag/retriever";

type Lang = "am" | "en";

type Msg = {
  id: string;
  role: "user" | "guide";
  text: string;
  secondary?: string | null;
  sources?: { id: string; category: string; score: number }[];
  ticketRef?: string | null;
};

const SUGGESTIONS: Record<Lang, string[]> = {
  am: [
    "የፋይዳ መታወቂያ እንዴት እየመዘገብኩ ነው?",
    "OTP መልእክት አልደረሰኝም",
    "ስሜ ላይ ስህተት አለ፣ እንዴት እጠግናለሁ?",
    "ይህ መተግበሪያ ምን መረጃ ይወስዳል?",
    "ሰው ጋር እንድነጋገር እፈልጋለሁ",
  ],
  en: [
    "How do I enrol for a Fayda ID?",
    "I did not receive the OTP",
    "There is a mistake in my name — how do I fix it?",
    "What data does this application take?",
    "I want to talk to a person",
  ],
};

export default function AssistPage() {
  const reduce = useReducedMotion();
  const [locale, setLocale] = useState<Lang>("am");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [msgs, reduce]);

  const corpus = useMemo(() => documents.slice(0, 12), []);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setInput("");
    setBusy(true);
    setMsgs((m) => [
      ...m,
      { id: `u${Date.now()}`, role: "user", text: message },
    ]);

    try {
      const res = await fetch("/api/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, locale }),
      });
      const data = (await res.json()) as {
        reply?: string;
        replySecondary?: string | null;
        escalated?: boolean;
        ticketRef?: string | null;
        sources?: Msg["sources"];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "unavailable");
        setMsgs((m) => [
          ...m,
          {
            id: `e${Date.now()}`,
            role: "guide",
            text:
              locale === "am"
                ? "አጠቃቀሙ አሁን አልተገኘም። እባክዎ ትንሽ ቆይታ ቆይተህ እንደገና ይሞክር።"
                : "The guide is unavailable right now. Please try again shortly.",
          },
        ]);
        return;
      }
      setMsgs((m) => [
        ...m,
        {
          id: `g${Date.now()}`,
          role: "guide",
          text: data.reply ?? "",
          secondary: data.replySecondary ?? null,
          sources: data.sources ?? [],
          ticketRef: data.ticketRef ?? null,
        },
      ]);
    } catch {
      setError("network");
      setMsgs((m) => [
        ...m,
        {
          id: `e${Date.now()}`,
          role: "guide",
          text: locale === "am" ? "የአገናኝነት ችግር ተፈጥሯል።" : "A connection error occurred.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[16rem_1fr]">
        {/* ── Corpus rail ─────────────────────────────────────────────── */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <p className="caption">የማህደረ ጥያቄዎች · Corpus</p>
          <h1 className="am mt-2 text-2xl font-semibold leading-tight text-green-900">
            የፋይዳ አስተዳደሪ ረዳት
          </h1>
          <p className="mt-1 font-serif text-[15px] italic text-ink-soft">
            Amharic / English guide
          </p>

          <div className="mt-5 flex border border-rule">
            {(["am", "en"] as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLocale(l)}
                className={`flex-1 px-3 py-2.5 transition-colors ${
                  locale === l ? "bg-green-700 text-panel" : "bg-panel hover:bg-paper"
                }`}
              >
                <span className={l === "am" ? "am text-[14px]" : "text-[14px]"}>
                  {l === "am" ? "አማርኛ" : "English"}
                </span>
              </button>
            ))}
          </div>

          <ul className="mt-6 border-t border-rule">
            {corpus.map((d) => (
              <li key={d.id} className="border-b border-rule py-2.5">
                <p className="num text-[11px] text-ink-faint">{d.id}</p>
                <p className="am mt-0.5 text-[13.5px] leading-snug text-ink">{d.title[locale]}</p>
                <p className="caption mt-1">{d.category}</p>
              </li>
            ))}
          </ul>
          <p className="caption mt-4">
            {documents.length} documents · BM25 over content/corpus.json
          </p>
        </aside>

        {/* ── Conversation ────────────────────────────────────────────── */}
        <section className="flex min-h-[70vh] flex-col border border-rule bg-panel">
          <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
            <p className="caption">የውይይት መዝገብ · Conversation</p>
            <p className="caption">{msgs.length} entries</p>
          </div>

          <div className="thin-scroll flex-1 space-y-6 overflow-y-auto px-5 py-6">
            {msgs.length === 0 && (
              <div className="border border-dashed border-rule-strong p-6">
                <p className="am text-[15px] leading-[1.9] text-ink">
                  ስለ ፋይዳ መታወቂያ ጥያቄዎን ይጠይቁ። መልስ ካልተገኘ በኩራት ተቋም ይላካል።
                </p>
                <p className="mt-2 text-[14.5px] leading-relaxed text-ink/75">
                  Ask anything about Fayda identity services. If the corpus cannot answer, the
                  guide opens a ticket in the back-office queue instead of inventing an answer.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {SUGGESTIONS[locale].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(s)}
                      className={`border border-rule-strong bg-paper px-3.5 py-2 text-left transition-colors hover:border-green-700 hover:bg-green-100/50 ${
                        locale === "am" ? "am text-[13.5px]" : "text-[13.5px]"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {msgs.map((m) => (
              <motion.article
                key={m.id}
                initial={reduce ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 0.61, 0.36, 1] }}
                className={m.role === "user" ? "flex justify-end" : ""}
              >
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] border-r-[3px] border-green-700 bg-green-100/55 px-4 py-3"
                      : "max-w-full border-l-[3px] border-rule-strong bg-paper/70 px-4 py-3.5"
                  }
                >
                  <p className="caption mb-1.5">
                    {m.role === "user" ? (locale === "am" ? "እርስዎ" : "You") : locale === "am" ? "ረዳቱ" : "Guide"}
                  </p>
                  <p
                    className={`whitespace-pre-wrap text-[15px] leading-[1.85] text-ink ${
                      locale === "am" ? "am" : ""
                    }`}
                  >
                    {m.text}
                  </p>
                  {m.secondary && (
                    <p className="mt-3 whitespace-pre-wrap border-t border-rule pt-3 text-[13.5px] leading-relaxed text-ink-soft">
                      {m.secondary}
                    </p>
                  )}
                  {m.ticketRef && (
                    <div className="mt-3 inline-flex items-center gap-3 border border-stamp/60 bg-stamp-soft/40 px-3 py-2">
                      <span className="caption text-stamp">
                        {locale === "am" ? "የትኩረት ቁጥር" : "Ticket"}
                      </span>
                      <span className="num text-[14px] font-medium text-stamp">{m.ticketRef}</span>
                    </div>
                  )}
                  {m.sources && m.sources.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-2 border-t border-rule pt-3">
                      {m.sources.map((s) => (
                        <li
                          key={s.id}
                          className="num border border-rule bg-panel px-2 py-1 text-[11px] text-ink-soft"
                          title={`${s.category} · score ${s.score}`}
                        >
                          {s.id} · {s.score}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </motion.article>
            ))}

            {busy && (
              <p className="caption animate-pulse">
                {locale === "am" ? "በመፈለግ ላይ…" : "Retrieving…"}
              </p>
            )}
            <div ref={bottom} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex flex-col gap-3 border-t border-rule p-4 sm:flex-row sm:items-end"
          >
            <label className="min-w-0 flex-1">
              <span className="caption block">
                {locale === "am" ? "ጥያቄዎን ይጻፉ" : "Your question"}
              </span>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                rows={2}
                maxLength={1200}
                placeholder={
                  locale === "am"
                    ? "ለምሳሌ፡ OTP መልእክት አልደረሰኝም…"
                    : "e.g. I did not receive the OTP…"
                }
                className={`mt-1.5 w-full resize-none border border-rule bg-paper px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-faint focus:border-green-700 focus:outline-none ${
                  locale === "am" ? "am" : ""
                }`}
              />
            </label>
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="h-[62px] shrink-0 border border-green-700 bg-green-700 px-7 text-panel transition-colors hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="am text-[15px]">{busy ? "…" : "ላክ"}</span>
              <span className="caption ml-2 text-panel/75">{busy ? "Sending" : "Send"}</span>
            </button>
          </form>

          {error && (
            <p className="caption border-t border-stamp/40 bg-stamp-soft/40 px-4 py-2 text-stamp">
              {error}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
