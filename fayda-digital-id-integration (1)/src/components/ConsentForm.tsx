"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Stamp } from "@/components/Stamp";

type ClaimRow = {
  key: string;
  am: string;
  en: string;
  value: string;
};

export function ConsentForm({
  cid,
  claims,
  acr,
}: {
  cid: string;
  claims: ClaimRow[];
  acr: string;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [state, setState] = useState<"idle" | "stamping" | "denied" | "expired">("idle");
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "allow" | "deny") {
    setState(decision === "allow" ? "stamping" : "denied");
    try {
      const res = await fetch("/api/auth/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cid, decision }),
      });
      const data = (await res.json()) as { next?: string; error?: string };
      if (!res.ok) {
        setState("expired");
        setError(data.error ?? "error");
        return;
      }
      if (data.next) {
        // Give the stamp a beat to land before the page moves.
        window.setTimeout(() => router.push(data.next as string), reduce ? 0 : 700);
      }
    } catch {
      setState("idle");
      setError("network");
    }
  }

  return (
    <div>
      <ul className="border-t border-rule">
        {claims.map((c, i) => (
          <motion.li
            key={c.key}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, delay: Math.min(i * 0.05, 0.35), ease: [0.22, 0.61, 0.36, 1] }}
            className="flex items-start gap-4 border-b border-rule py-4"
          >
            <span
              className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center border border-green-700 bg-green-700 text-[11px] leading-none text-panel"
              aria-hidden
            >
              ✓
            </span>
            <span className="min-w-0 flex-1">
              <span className="am block text-[15px] leading-snug text-green-900">{c.am}</span>
              <span className="caption mt-1 block">{c.en}</span>
            </span>
            <span className="num shrink-0 text-right text-[13.5px] text-ink">{c.value}</span>
          </motion.li>
        ))}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="caption">acr · {acr || "—"}</p>
        <p className="caption">Nothing else is requested, stored or logged</p>
      </div>

      <div className="relative mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => decide("allow")}
          disabled={state === "stamping" || state === "expired"}
          className="inline-flex items-center justify-center gap-3 border border-green-700 bg-green-700 px-8 py-4 text-panel transition-colors hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="am text-[15px] font-medium">ይፈቅዱ</span>
          <span className="caption text-panel/75">Allow</span>
        </button>

        <button
          type="button"
          onClick={() => decide("deny")}
          disabled={state === "stamping" || state === "expired"}
          className="inline-flex items-center justify-center gap-3 border border-rule-strong px-8 py-4 transition-colors hover:border-stamp hover:text-stamp disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="am text-[15px]">አትፈቅዱ</span>
          <span className="caption">Deny</span>
        </button>

        {(state === "stamping" || state === "denied") && (
          <div className="pointer-events-none absolute -top-16 right-0 sm:right-8">
            <Stamp
              label={state === "stamping" ? "Granted" : "Denied"}
              sub={state === "stamping" ? "ተፈቅዷል" : "ተከልክሏል"}
              tone={state === "denied" ? "red" : "green"}
            />
          </div>
        )}
      </div>

      {state === "expired" && (
        <div role="alert" className="mt-6 border-l-[3px] border-stamp bg-stamp-soft/45 px-4 py-3.5">
          <p className="caption text-stamp">ጊዜው አልፎል · Expired</p>
          <p className="am mt-1.5 text-[14.5px]">
            የግባታ ጊዜው አልፎል። እባክዎ እንደገና ይግቡ።
          </p>
          <p className="mt-1 text-[14px] text-ink/75">
            The sign-in window expired ({error ?? "expired"}). Please start again.
          </p>
        </div>
      )}

      {state === "denied" && !error && (
        <div className="mt-6 border-l-[3px] border-stamp bg-stamp-soft/45 px-4 py-3.5">
          <p className="caption text-stamp">ተከልክሏል · Denied</p>
          <p className="am mt-1.5 text-[14.5px]">ፈቃድ አልተሰጠም። ምንም መረጃ አልተካከለም።</p>
          <p className="mt-1 text-[14px] text-ink/75">
            Consent denied — no claim was written to the session.
          </p>
        </div>
      )}
    </div>
  );
}
