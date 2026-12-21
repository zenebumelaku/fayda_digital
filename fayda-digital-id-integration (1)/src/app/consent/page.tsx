import { readConsentRecord } from "@/lib/oidc/session";
import { ConsentForm } from "@/components/ConsentForm";
import Link from "next/link";

export const dynamic = "force-dynamic";

const NOT_REQUESTED = [
  { am: "ኢሜይል", en: "Email address" },
  { am: "አድራሻ", en: "Postal address" },
  { am: "የልደት ቀን", en: "Date of birth" },
  { am: "ጾታ / ቀርተኛነት", en: "Gender" },
  { am: "የፊት ምስል", en: "Face image" },
  { am: "የጣት ምስል", en: "Fingerprint" },
  { am: "የፋይዳ ቁጥር (FIN/FAN)", en: "Fayda number (FIN/FAN)" },
];

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>;
}) {
  const { c } = await searchParams;
  const record = c ? await readConsentRecord(c) : null;

  if (!record) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <div className="border border-rule bg-panel p-8">
          <p className="caption text-stamp">ጊዜው አልፎል · Session expired</p>
          <h1 className="am mt-3 text-2xl font-semibold text-green-900">የፍቃድ ጊዜው አልፎል</h1>
          <p className="mt-3 text-[15px] text-ink/80">
            This consent request has expired or was already used. Start the sign-in again.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex border border-green-700 bg-green-700 px-6 py-3.5 text-panel transition-colors hover:bg-green-900"
          >
            <span className="am text-[15px]">ወደ ግባታ ገጽ ተመለስ</span>
          </Link>
        </div>
      </div>
    );
  }

  const claims = [
    { key: "name", am: "ስም", en: "Name", value: record.claims.name ?? "—" },
    {
      key: "phone",
      am: "ስልክ ቁጥር (ተሸጋሪ)",
      en: "Phone number (masked)",
      value: record.claims.phone_number ?? "—",
    },
    {
      key: "locale",
      am: "የቋንቋ ምርጫ",
      en: "Preferred language",
      value: record.claims.locale ?? "am",
    },
    { key: "sub", am: "የተለይቶ መለያ", en: "Pseudonymous subject", value: record.claims.sub_display ?? "—" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5">
      <div className="grid grid-cols-1 border-x border-b border-rule bg-panel lg:grid-cols-[19rem_1fr]">
        <aside className="relative border-b border-rule lg:border-b-0 lg:border-r">
          <div className="perforate-y absolute right-0 top-0 hidden h-full w-2 lg:block" aria-hidden />
          <div className="p-6 lg:pr-8">
            <p className="caption">የፍቃድ ቀበጠራ · Consent stub</p>
            <p className="num mt-2 text-3xl font-medium text-green-900">
              {record.claims.sub_display ?? "—"}
            </p>
            <p className="caption mt-1">Pseudonymous subject</p>

            <div className="mt-7 border-t border-rule pt-5">
              <p className="caption">የተከለከለ · Not requested</p>
              <ul className="mt-3 space-y-2">
                {NOT_REQUESTED.map((n) => (
                  <li key={n.en} className="flex items-start gap-2.5">
                    <span className="mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center border border-stamp/70 text-[10px] leading-none text-stamp" aria-hidden>
                      ✕
                    </span>
                    <span className="min-w-0">
                      <span className="am block text-[13.5px] text-ink-soft">{n.am}</span>
                      <span className="caption block">{n.en}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="am mt-7 border-t border-rule pt-5 text-[13.5px] leading-[1.9] text-ink/80">
              የምትፈቅዱትን ብቻ እንቀጥላለን። የማይጠይቁት ከዚህ በታች ተመዝግበዋል።
            </p>
          </div>
        </aside>

        <div className="p-6 sm:p-10">
          <p className="caption">የመረጃ ማጋራት ፈቃድ · Data-sharing consent</p>
          <h1 className="am mt-3 text-[1.9rem] font-semibold leading-tight text-green-900">
            እነዚህን መረጃዎች ለማጋራት ይፈቅዱ?
          </h1>
          <p className="mt-2 font-serif text-lg italic text-ink-soft">
            Share exactly these four values — nothing more.
          </p>

          <div className="mt-7">
            <ConsentForm cid={c as string} claims={claims} acr={record.acr ?? ""} />
          </div>

          <p className="am mt-8 border-t border-rule pt-5 text-[13.5px] leading-[1.9] text-ink-soft">
            መረጃዎ በአሳሽ ላይ አይቀመጥም፤ በሰርቨር ላይ ብቻ ይቀመጣል። 30 ደቂቃ ካልተጠቀሙ ስብሰባው
            ራሱ ይዘጋል።
          </p>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            Nothing is kept in the browser. The session is server-side and closes after 30 minutes
            of inactivity.
          </p>
        </div>
      </div>
    </div>
  );
}
