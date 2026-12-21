import Link from "next/link";

const PROOFS = [
  {
    n: "01",
    am: "ተፈጥሯዊ የ OIDC ግባታ",
    en: "Authorization code + PKCE",
    detail:
      "Fresh state, nonce and S256 code challenge on every attempt; single-use server-held transaction; ID token signature, iss, aud, exp, nonce, auth_time and acr all verified before anything is issued.",
  },
  {
    n: "02",
    am: "ዝቅተኛ የዕውቀት ውሳኔ",
    en: "Minimum claims by construction",
    detail:
      "Name and a masked phone number. Email, address, date of birth, photo and every biometric sample are requested as “not essential” and dropped before the session is written.",
  },
  {
    n: "03",
    am: "አማርኛ / እንግሊዝኛ ረዳት",
    en: "Bilingual guide with a real hand-off",
    detail:
      "BM25 retrieval over the FAQ and step corpus. Below the confidence threshold — or when you ask for a person — the guide opens a ticket in the back-office queue instead of guessing.",
  },
  {
    n: "04",
    am: "የማህበረ ረድት መዝገብ",
    en: "Back office and audit trail",
    detail:
      "A ruled register of tickets and audit events. Every payload passes through one redaction contract, so no personal data can reach a log line or a table row.",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-5">
      {/* ── Ledger spread ─────────────────────────────────────────────── */}
      <section className="grid grid-cols-1 gap-0 border-b border-rule lg:grid-cols-[1.05fr_1fr]">
        <div className="flex flex-col justify-between border-rule py-12 pr-0 lg:border-r lg:py-16 lg:pr-10">
          <div>
            <p className="caption">የፋይዳ ዲጂታል መታወቂያ · Relying party demo</p>
            <h1 className="mt-5 font-serif text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-green-900 sm:text-[3.4rem]">
              <span className="am block leading-[1.18]">የማንነት ማረጋገጫ መስመር</span>
              <span className="mt-2 block text-ink">The verification counter,</span>
              <span className="block italic text-ink-soft">rebuilt as software.</span>
            </h1>
            <p className="am mt-6 max-w-xl text-[15px] text-ink/90">
              ይህ ማሳያ በኢትዮጵያ የፋይዳ ዲጂታል መታወቂያ ከeSignet ሳንድቦክስ ጋር በOpenID Connect የሚገናኝ
              የพึ่งพา ባህሪ (relying party) ነው። በክፍል ክፍል የሚያሳይው ደግሞ የግባታ ሂደቱ፣ የተፈቀደው መረጃ
              እና የአስተዳደሪ ትኩረት ነው።
            </p>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink/80">
              A demonstration relying party for Ethiopia&apos;s Fayda digital ID, talking to the
              eSignet developer sandbox over OpenID Connect. It walks the whole authentication
              sequence, shows exactly what was shared, and hands anything it cannot answer to a
              human queue.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="group inline-flex items-center gap-3 border border-green-700 bg-green-700 px-6 py-3.5 text-panel transition-colors hover:bg-green-900"
              >
                <span className="am text-[15px] font-medium">ግባ ይጀምሩ</span>
                <span className="caption text-panel/75 group-hover:text-panel">Start sign-in</span>
              </Link>
              <Link
                href="/assist"
                className="inline-flex items-center gap-3 border border-rule-strong bg-panel px-6 py-3.5 transition-colors hover:border-green-700"
              >
                <span className="am text-[15px]">የረዳት ጥያቄ ይጠይቁ</span>
                <span className="caption">Ask the guide</span>
              </Link>
            </div>
          </div>

          <dl className="mt-12 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-rule pt-6 sm:grid-cols-3">
            {[
              ["Endpoint", "esignet.ida.fayda.et"],
              ["Client auth", "private_key_jwt"],
              ["PKCE", "S256 only"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="caption">{k}</dt>
                <dd className="num mt-1.5 break-all text-[13px] text-green-900">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative min-h-[320px] overflow-hidden border-t border-rule lg:min-h-full lg:border-t-0">
          <img
            src="/images/counter.jpg"
            alt="A service counter with an open ledger, a perforated queue ticket and a green rubber stamp"
            className="absolute inset-0 h-full w-full object-cover object-center"
            loading="eager"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-paper/85 via-paper/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6">
            <div className="inline-block border border-green-700/70 bg-paper/90 px-4 py-3">
              <p className="caption">Document no.</p>
              <p className="num mt-1 text-lg font-medium text-green-900">RP-DEMO-2026</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── The register: four numbered rows, hairline ruled ──────────── */}
      <section className="py-14">
        <div className="flex items-baseline justify-between border-b border-rule pb-3">
          <h2 className="font-serif text-xl font-semibold text-green-900">ማስረጃዎች · What this proves</h2>
          <p className="caption">Register of controls</p>
        </div>

        <ol>
          {PROOFS.map((p) => (
            <li
              key={p.n}
              className="grid grid-cols-[3.2rem_1fr] gap-x-4 border-b border-rule py-6 transition-colors hover:bg-panel sm:grid-cols-[4.5rem_minmax(0,20rem)_1fr] sm:gap-x-8"
            >
              <span className="num text-2xl font-medium text-stamp sm:text-3xl">{p.n}</span>
              <div>
                <h3 className="am text-[15px] font-medium leading-snug text-green-900">{p.am}</h3>
                <p className="caption mt-1.5">{p.en}</p>
              </div>
              <p className="col-span-2 mt-3 text-[14.5px] leading-relaxed text-ink/85 sm:col-span-1 sm:mt-0">
                {p.detail}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Security band ─────────────────────────────────────────────── */}
      <section className="mb-4 grid grid-cols-1 gap-0 border border-rule bg-panel md:grid-cols-3">
        {[
          {
            am: "የአጥፋ መረጃ አይቀመጥም",
            en: "No biometric data",
            body: "No face image, no fingerprint, no template. Proofing happens at the identity service; only the result crosses into this app.",
          },
          {
            am: "በመዝገብ ላይ የግል መረጃ የለም",
            en: "No personal data in logs",
            body: "One redaction contract for stdout and the audit table. Actors are fingerprinted; claim keys are recorded, values are not.",
          },
          {
            am: "ምስጢሮች በአካባቢ ሁኔታ",
            en: "Secrets in env only",
            body: "The client key, client ID and admin passphrase are read from process.env. Nothing is committed, nothing ships to the browser.",
          },
        ].map((c, i) => (
          <div key={c.en} className={`p-6 ${i < 2 ? "border-b border-rule md:border-r md:border-b-0" : ""}`}>
            <div className="mb-3 h-1 w-10 bg-stamp" />
            <h3 className="am text-[15px] font-medium text-green-900">{c.am}</h3>
            <p className="caption mt-1.5">{c.en}</p>
            <p className="mt-3 text-[14px] leading-relaxed text-ink/80">{c.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
