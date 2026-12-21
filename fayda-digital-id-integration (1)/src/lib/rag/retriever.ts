import corpusJson from "../../../content/corpus.json";

/**
 * Retrieval over the FAQ / step corpus.
 *
 * This is a local, dependency-free retriever: per-language tokenisation plus
 * BM25 scoring over title, body and step text. It is deliberately not a vector
 * store — the demo must run in CI with no embedding API key and no network.
 * Swapping `retrieve()` for an embedding index is an isolated change: the
 * contract is `retrieve(query, locale, k) -> Hit[]`.
 */

export type Lang = "am" | "en";

export type CorpusDoc = {
  id: string;
  category: string;
  lang: Lang[];
  title: Record<Lang, string>;
  body: Record<Lang, string>;
  steps: Record<Lang, string[]>;
};

export type Hit = {
  doc: CorpusDoc;
  score: number;
  lang: Lang;
  snippet: string;
};

const corpus = corpusJson as { documents: CorpusDoc[] };
export const documents: CorpusDoc[] = corpus.documents;

// ── Tokenisation ─────────────────────────────────────────────────────────────

const STOP_EN = new Set([
  "the","a","an","and","or","of","to","in","on","for","is","are","was","were","it","this",
  "that","with","my","your","you","i","we","do","does","how","what","when","can","not","no",
]);

/**
 * Ethiopic script is written with spaces between words, so a plain split works
 * for Amharic; we additionally strip Ge'ez word-final inflectional suffixes so
 * "ማመዝገቡ" and "ማመዝገብ" land in the same bucket.
 */
export function tokenize(text: string, lang: Lang): string[] {
  const lower = text.toLowerCase();
  const raw = lower.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (lang === "en") {
    return raw.flatMap((t) => (t.length > 3 && !STOP_EN.has(t) ? [t, t.slice(0, -1)] : [t]));
  }
  return raw.flatMap((t) => {
    if (t.length < 3) return [t];
    const stem = t.replace(/[\u1200-\u137F]{2,}[ኧኩኪዪዬ]/gu, "");
    return stem && stem !== t ? [t, stem] : [t];
  });
}

export function detectLocale(text: string): Lang {
  return /[\u1200-\u137F]/.test(text) ? "am" : "en";
}

// ── Index ────────────────────────────────────────────────────────────────────

type Entry = { doc: CorpusDoc; lang: Lang; tokens: string[] };

function docText(doc: CorpusDoc, lang: Lang): string {
  return [doc.title[lang], doc.body[lang], ...(doc.steps[lang] ?? [])].join(" ");
}

let index: Entry[] | null = null;
let df: Map<string, number> | null = null;
let avgLen = 1;

function buildIndex(): { entries: Entry[]; df: Map<string, number>; avgLen: number } {
  if (index && df) return { entries: index, df, avgLen };
  const entries: Entry[] = [];
  const counts = new Map<string, number>();
  let total = 0;

  for (const doc of documents) {
    for (const lang of doc.lang) {
      const tokens = tokenize(docText(doc, lang), lang);
      entries.push({ doc, lang, tokens });
      total += tokens.length;
      for (const t of new Set(tokens)) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  index = entries;
  df = counts;
  avgLen = total / Math.max(entries.length, 1);
  return { entries, df, avgLen };
}

export function resetIndexForTests(): void {
  index = null;
  df = null;
  avgLen = 1;
}

// ── Scoring ──────────────────────────────────────────────────────────────────

const K1 = 1.2;
const B = 0.75;

function bm25(queryTokens: string[], entry: Entry, df: Map<string, number>, avg: number): number {
  const tf = new Map<string, number>();
  for (const t of entry.tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const N = Math.max(index?.length ?? 1, 1);

  let score = 0;
  for (const q of queryTokens) {
    const f = tf.get(q);
    if (!f) continue;
    const n = df.get(q) ?? 0;
    const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
    // Clamp the length-normalisation term: without it a document far longer
    // than the corpus average can drive the denominator negative.
    const norm = Math.max(0.25, 1 - B * (entry.tokens.length / avg));
    score += idf * ((f * (K1 + 1)) / (f + K1 * norm));
  }
  return score;
}

export type RetrieveOptions = {
  k?: number;
  /** Only consider documents tagged with this language. */
  lang?: Lang;
};

export function retrieve(query: string, opts: RetrieveOptions = {}): Hit[] {
  const { entries, df: dfMap, avgLen: avg } = buildIndex();
  const k = opts.k ?? 3;
  const primary = opts.lang ?? detectLocale(query);
  const qTokens = tokenize(query, primary);

  const scored = entries
    .filter((e) => (opts.lang ? e.lang === opts.lang : true))
    .map((e) => {
      const s = bm25(qTokens, e, dfMap, avg);
      // Prefer the language the question was asked in, but do not exclude the
      // other one — a user may ask in Amharic about an English-only article.
      const bonus = e.lang === primary ? 1 : 0.72;
      return { e, score: s * bonus };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);

  return scored.map(({ e, score }) => ({
    doc: e.doc,
    score,
    lang: e.lang,
    snippet: makeSnippet(e.doc, e.lang, qTokens),
  }));
}

function makeSnippet(doc: CorpusDoc, lang: Lang, qTokens: string[]): string {
  const text = `${doc.title[lang]} — ${doc.body[lang]}`;
  const sentences = text.split(/(?<=[።.!?])\s+/);
  const hit = sentences.find((s) => tokenize(s, lang).some((t) => qTokens.includes(t)));
  return (hit ?? sentences[0] ?? text).slice(0, 420);
}

/** Score of the best hit — the escalation threshold lives here. */
export function bestScore(hits: Hit[]): number {
  return hits.length ? hits[0].score : 0;
}

export const ESCALATION_THRESHOLD = Number(process.env.RAG_ESCALATION_THRESHOLD ?? 4.5);

const ESCALATION_PHRASES: Record<Lang, string[]> = {
  en: [
    "talk to a person",
    "human agent",
    "speak to someone",
    "real person",
    "call me back",
    "not helpful",
    "still stuck",
    "complaint",
    "escalate",
    "supervisor",
  ],
  am: [
    "ሰው ጋር እንድነጋገር",
    "ሰራተኛ",
    "በስልክ ደውሉልኝ",
    "ችግር አላካቅለሁ",
    "አልረዳኝም",
    "ማሳያ ማኅበር",
    "ወደ ኦፊስ",
  ],
};

export function wantsHuman(message: string, lang: Lang): boolean {
  const lower = message.toLowerCase();
  return ESCALATION_PHRASES[lang].some((p) => lower.includes(p));
}
