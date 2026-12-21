import Link from "next/link";
import { oidc } from "@/lib/oidc/config";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, { am: string; en: string }> = {
  state_mismatch: { am: "የምስል ሁኔታ (state) አልተዛመደም — እባክዎ እንደገና ይሞክሩ።", en: "State did not match — please try again." },
  nonce_mismatch: { am: "የንንክ (nonce) አልተዛመደም — እባክዎ እንደገና ይሞክሩ።", en: "Nonce did not match — please try again." },
  consent_denied: { am: "ፈቃድዎ አልተሰጠም። መረጃ አይተካከልም።", en: "Consent was denied. No data was shared." },
  invalid_request: { am: "የጊዜው ጥያቄ አልተቀበለም።", en: "The request was rejected by the provider." },
  invalid_token: { am: "የማረጋገጫ መለያ አልተቀበለም።", en: "The token was rejected." },
  internal: { am: "በስህተት ተጋልጧል — እባክዎ እንደገና ይሞክሩ።", en: "Something failed — please try again." },
  access_denied: { am: "መውጣት ተከልክሏል።", en: "Access was denied." },
  not_signed_in: { am: "ወይም ይግቡ።", en: "Please sign in first." },
  client_not_configured: {
    am: "የሳንድቦክስ መለያ አልተዘጋጀም — በ .env ውስጥ ESIGNET_CLIENT_IDና ESIGNET_CLIENT_PRIVATE_KEY ያስገቡ።",
    en: "Sandbox credentials are not configured — set ESIGNET_CLIENT_ID and ESIGNET_CLIENT_PRIVATE_KEY in .env.",
  },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; locale?: string }>;
}) {
  const params = await searchParams;
  const error = params.error ? ERRORS[params.error] : undefined;
  const isDemo = !process.env.ESIGNET_CLIENT_ID;

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="grid grid-cols-1 border-x border-b border-rule bg-panel lg:grid-cols-[19rem_1fr]">
        {/* ── Document rail: perforated stub + step ledger ─────────────── */}
        <aside className="relative border-b border-rule lg:border-b-0 lg:border-r">
          <div className="perforate-y absolute right-0 top-0 hidden h-full w-2 lg:block" aria-hidden />
          <div className="p-6 lg:pr-8">
            <p className="caption">የአገልግሎት ቀበጠራ · Service stub</p>
            <p className="num mt-2 text-3xl font-medium text-green-900">TK-0001</p>
            <p className="caption mt-1">Issued at sign-in</p>

            <div className="mt-7 border-t border-rule pt-5">
              <p className="caption">የጠይቋቸው መረጃ · Requested</p>
              <ul className="mt-3 space-y-2.5">
                {[
                  { am: "ስም", en: "Name", keep: true },
                  { am: "ስልክ ቁጥር (ተሸጋሪ)", en: "Phone (masked)", keep: true },
                  { am: "የቋንቋ ምርጫ", en: "Locale", keep: true },
                  { am: "ኢሜይል", en: "Email", keep: false },
                  { am: "አድራሻ", en: "Address", keep: false },
                  { am: "የልደት ቀን", en: "Date of birth", keep: false },
                  { am: "የፊት / የጣት ምስል", en: "Face / fingerprint", keep: false },
                ].map((c) => (
                  <li key={c.en} className="flex items-start gap-2.5">
                    <span
                      className={`mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center border text-[10px] leading-none ${
                        c.keep
                          ? "border-green-700 bg-green-700 text-panel"
                          : "border-stamp/70 text-stamp"
                      }`}
                      aria-hidden
                    >
                      {c.keep ? "✓" : "✕"}
                    </span>
                    <span className="min-w-0">
                      <span className={`am block text-[13.5px] ${c.keep ? "text-ink" : "text-ink-soft line-through"}`}>
                        {c.am}
                      </span>
                      <span className="caption block">{c.en}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7 border-t border-rule pt-5">
              <p className="caption">የመዝገብ ደረጃ · Ledger steps</p>
              <ol className="mt-3 space-y-2">
                {[
                  ["01", "PKCE + state + nonce"],
                  ["02", "eSignet authentication"],
                  ["03", "RP consent screen"],
                  ["04", "Minimum-claims session"],
                ].map(([n, label]) => (
                  <li key={n} className="flex items-baseline gap-3">
                    <span className="num text-[13px] text-stamp">{n}</span>
                    <span className="text-[13.5px] text-ink/85">{label}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </aside>

        {/* ── Interaction column ───────────────────────────────────────── */}
        <div className="p-6 sm:p-10">
          <p className="caption">የግባታ ገጽ · Sign-in</p>
          <h1 className="am mt-3 text-[2rem] font-semibold leading-tight text-green-900">
            በፋይዳ ይግቡ
          </h1>
          <p className="mt-2 font-serif text-lg italic text-ink-soft">
            Sign in with Fayda — eSignet sandbox
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 border-l-[3px] border-stamp bg-stamp-soft/45 px-4 py-3.5"
            >
              <p className="caption text-stamp">ትክክል አይደለም · Rejected</p>
              <p className="am mt-1.5 text-[14.5px] text-ink">{error.am}</p>
              <p className="mt-1 text-[14px] text-ink/75">{error.en}</p>
            </div>
          )}

          <p className="am mt-7 max-w-2xl text-[15px] leading-[1.9] text-ink/90">
            ይህ ሂደት ወደ eSignet ይዛወራል። ከእርስዎ የሚጠይቁት ስምና የስልክ ቁጥር (ተሸጋሪ) ብቻ ነው።
            የማንነት ማረጋገጫው በአይዲ አገልግሎት ውስጥ ይደረጋል፤ የአጥፋ መረጃ ከዚህ መተግበሪያ ውስጥ
            አይቀመጥም።
          </p>
          <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-ink/75">
            This hands off to eSignet. Only your name and a masked phone number are requested.
            Proofing happens inside the identity service; no biometric data ever enters this app.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href="/api/auth/start?locale=am"
              className="group inline-flex items-center justify-center gap-3 border border-green-700 bg-green-700 px-7 py-4 text-panel transition-colors hover:bg-green-900"
            >
              <svg width="17" height="17" viewBox="0 0 32 32" aria-hidden="true">
                <path d="M10.4 2.5h11.2l7.9 7.9v11.2l-7.9 7.9H10.4l-7.9-7.9V10.4z" fill="none" stroke="currentColor" strokeWidth="2.4" />
                <path d="M16 8.6v14.8M9.4 16h13.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
              <span className="am text-[15px] font-medium">በፋይዳ ይግቡ</span>
              <span className="caption text-panel/70 group-hover:text-panel">Continue</span>
            </a>

            <a
              href="/api/auth/start?locale=en"
              className="inline-flex items-center justify-center gap-3 border border-rule-strong px-7 py-4 transition-colors hover:border-green-700 hover:bg-paper"
            >
              <span className="text-[15px]">Sign in (English)</span>
            </a>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-rule pt-6 sm:grid-cols-2">
            <div>
              <p className="caption">Redirect URI (pre-registered)</p>
              <p className="num mt-1.5 break-all text-[13px] text-green-900">{oidc.redirectUri}</p>
            </div>
            <div>
              <p className="caption">Environment</p>
              <p className="num mt-1.5 text-[13px] text-green-900">{oidc.baseUrl}</p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {isDemo
                  ? "No ESIGNET_CLIENT_ID set — configure sandbox credentials in .env to run the live flow."
                  : "Sandbox credentials loaded from env."}
              </p>
            </div>
          </div>

          <p className="mt-6 text-[13.5px] text-ink-soft">
            No credentials? Read{" "}
            <Link href="/assist" className="text-green-700 underline underline-offset-2">
              the guide
            </Link>{" "}
            or open the{" "}
            <Link href="/admin" className="text-green-700 underline underline-offset-2">
              back office
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
