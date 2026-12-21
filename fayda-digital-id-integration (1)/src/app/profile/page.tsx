import Link from "next/link";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/oidc/session";
import { LogoutButton } from "@/components/LogoutButton";
import { oidc } from "@/lib/oidc/config";

export const dynamic = "force-dynamic";

const NOT_COLLECTED = [
  { am: "ኢሜይል አድራሻ", en: "Email address", why: "The service does not need to contact you by email." },
  { am: "የቤት አድራሻ", en: "Home address", why: "No physical delivery or residency check is performed." },
  { am: "የልደት ቀን", en: "Date of birth", why: "Age verification is not part of this service." },
  { am: "የፊት ምስል", en: "Face image", why: "Proofing happens at the identity service, not here." },
  { am: "የጣት ምስል", en: "Fingerprint", why: "No biometric sample is requested, received or stored." },
  { am: "የፋይዳ ቁጥር FIN / FAN", en: "Fayda number (FIN/FAN)", why: "Only the pairwise pseudonymous subject is used." },
  { am: "የባንክ ወይም የስልክ መረጃ", en: "Financial or carrier data", why: "Out of scope for this demo." },
];

export default async function ProfilePage() {
  const session = await readSession();
  if (!session) redirect("/login?error=not_signed_in");

  const claims = session.claims;
  const authTime = session.authTime
    ? new Date(session.authTime).toISOString().replace("T", " ").slice(0, 16) + " UTC"
    : "—";

  const rows: { key: string; am: string; en: string; value: string; mono?: boolean }[] = [
    { key: "name", am: "ስም", en: "Name", value: claims.name ?? "—" },
    { key: "phone_number", am: "ስልክ ቁጥር", en: "Phone number (masked)", value: claims.phone_number ?? "—", mono: true },
    { key: "locale", am: "የቋንቋ ምርጫ", en: "Preferred language", value: claims.locale ?? "am", mono: true },
    { key: "sub", am: "የተለይቶ መለያ", en: "Pseudonymous subject", value: claims.sub_display ?? "—", mono: true },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_19rem]">
        {/* ── Main register ───────────────────────────────────────────── */}
        <section>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
            <div>
              <p className="caption">የመገለጫ ማስታወሻ · Profile record</p>
              <h1 className="am mt-2 text-[2rem] font-semibold leading-tight text-green-900">
                የመገለጫ ገጽ
              </h1>
              <p className="mt-1 font-serif text-lg italic text-ink-soft">
                Minimum claims, nothing else
              </p>
            </div>
            <div className="flex gap-3">
              <Link
                href="/assist"
                className="inline-flex items-center gap-3 border border-green-700 px-5 py-3 text-green-700 transition-colors hover:bg-green-100"
              >
                <span className="am text-[14.5px]">ረዳት</span>
                <span className="caption text-green-700">Guide</span>
              </Link>
              <LogoutButton />
            </div>
          </div>

          <p className="caption mt-7">የተጠቀመው መረጃ · Values held</p>
          <dl className="mt-3 border-t border-rule">
            {rows.map((r) => (
              <div
                key={r.key}
                className="grid grid-cols-[minmax(0,10rem)_1fr] items-baseline gap-4 border-b border-rule py-4 sm:grid-cols-[minmax(0,13rem)_1fr]"
              >
                <dt className="min-w-0">
                  <span className="am block text-[14.5px] leading-snug text-green-900">{r.am}</span>
                  <span className="caption mt-1 block">{r.en}</span>
                  <span className="num mt-1.5 block text-[11px] text-ink-faint">{r.key}</span>
                </dt>
                <dd
                  className={`min-w-0 break-words text-[16px] text-ink ${r.mono ? "num" : "font-serif"}`}
                >
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-10">
            <p className="caption text-stamp">የማንገዱት · Not collected</p>
            <h2 className="am mt-2 text-xl font-semibold text-green-900">
              እዚህ መተግበሪያው የማይጠይቁት
            </h2>
            <p className="mt-1 font-serif text-[15px] italic text-ink-soft">
              Requested as “not essential”, then dropped before the session was written.
            </p>

            <ul className="mt-5 border-t border-rule">
              {NOT_COLLECTED.map((n) => (
                <li
                  key={n.en}
                  className="grid grid-cols-[1.25rem_1fr] gap-x-3 border-b border-rule py-3.5 sm:grid-cols-[1.25rem_minmax(0,15rem)_1fr]"
                >
                  <span className="mt-1 text-[13px] leading-none text-stamp" aria-hidden>
                    ✕
                  </span>
                  <span className="min-w-0">
                    <span className="am block text-[14.5px] leading-snug text-ink">{n.am}</span>
                    <span className="caption mt-1 block">{n.en}</span>
                  </span>
                  <span className="col-span-2 mt-1.5 text-[13.5px] leading-relaxed text-ink-soft sm:col-span-1 sm:mt-0">
                    {n.why}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Document rail ───────────────────────────────────────────── */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="border border-rule bg-panel p-6">
            <p className="caption">የስብሰባ መረጃ · Session</p>
            <dl className="mt-4 space-y-4">
              <div>
                <dt className="caption">Authentication time</dt>
                <dd className="num mt-1 text-[13.5px] text-green-900">{authTime}</dd>
              </div>
              <div>
                <dt className="caption">Assurance level (acr)</dt>
                <dd className="num mt-1 break-all text-[13.5px] text-green-900">{session.acr || "—"}</dd>
              </div>
              <div>
                <dt className="caption">Session lifetime</dt>
                <dd className="num mt-1 text-[13.5px] text-green-900">
                  {Math.round(oidc.sessionTtlSeconds / 60)} min · server-side
                </dd>
              </div>
              <div>
                <dt className="caption">Storage</dt>
                <dd className="mt-1 text-[13.5px] text-ink">
                  HttpOnly · SameSite=Lax · opaque id only
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 border-l-[3px] border-green-700 bg-green-100/50 p-5">
            <p className="caption text-green-900">ማስታወሻ · Note</p>
            <p className="am mt-2 text-[13.5px] leading-[1.9] text-ink">
              የእጅ ፊትና የጣት ምስል በዚህ መተግበሪያው ውስጥ አይቀመጥም። የማረጋገጫ ሂደቱ በአይዲ አገልግሎት
              ይደረጋል፤ ውጤቱ ብቻ ይቀመጣል።
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
