"use client";

import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MotionRow } from "@/components/MotionRow";

type Ticket = {
  id: number;
  ref: string;
  status: string;
  priority: string;
  locale: string;
  category: string;
  subject: string;
  body: string;
  requesterFp: string | null;
  assignee: string | null;
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
};

type AuditRow = {
  id: number;
  at: string;
  action: string;
  outcome: string;
  actorFp: string | null;
  requestId: string | null;
  detail: Record<string, unknown> | null;
  severity: number;
};

const STATUS_LABEL: Record<string, { am: string; en: string }> = {
  open: { am: "ክፍት", en: "Open" },
  triaged: { am: "በትኩረት ላይ", en: "Triaged" },
  resolved: { am: "ተፈትቷል", en: "Resolved" },
};

export default function AdminPage() {
  const reduce = useReducedMotion();
  const [auth, setAuth] = useState<"unknown" | "checking" | "in" | "out">("checking");
  const [token, setToken] = useState("");
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [demoHint, setDemoHint] = useState(false);

  const [tab, setTab] = useState<"tickets" | "audit">("tickets");
  const [filter, setFilter] = useState("all");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [logs, setLogs] = useState<AuditRow[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([
        fetch("/api/admin/tickets", { cache: "no-store" }),
        fetch("/api/admin/audit?limit=150", { cache: "no-store" }),
      ]);
      if (t.status === 401 || a.status === 401) {
        setAuth("out");
        return;
      }
      const tj = (await t.json()) as { tickets?: Ticket[] };
      const aj = (await a.json()) as { logs?: AuditRow[] };
      setTickets(tj.tickets ?? []);
      setLogs(aj.logs ?? []);
      setAuth("in");
    } catch {
      setTickets([]);
      setLogs([]);
      setAuth("out");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setTokenError(null);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) {
      setTokenError("bad_token");
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (j.error === "admin_not_configured") setDemoHint(true);
      return;
    }
    setToken("");
    await load();
  }

  async function setStatus(ref: string, status: string) {
    setActionError(null);
    const res = await fetch("/api/admin/tickets", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ref, status }),
    });
    if (res.status === 401) {
      setAuth("out");
      return;
    }
    if (!res.ok) {
      setActionError("update_failed");
      return;
    }
    setTickets((prev) =>
      prev ? prev.map((t) => (t.ref === ref ? { ...t, status, updatedAt: new Date().toISOString() } : t)) : prev,
    );
  }

  const visible = (tickets ?? []).filter((t) => filter === "all" || t.status === filter);
  const counts = {
    all: tickets?.length ?? 0,
    open: tickets?.filter((t) => t.status === "open").length ?? 0,
    triaged: tickets?.filter((t) => t.status === "triaged").length ?? 0,
    resolved: tickets?.filter((t) => t.status === "resolved").length ?? 0,
  };

  // ── Gate ────────────────────────────────────────────────────────────────
  if (auth === "checking") {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16">
        <p className="caption animate-pulse">የስብሰባ መዝገብ በመክፈት ላይ · Opening the register…</p>
      </div>
    );
  }

  if (auth === "out") {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <div className="border border-rule bg-panel p-8">
          <p className="caption">የገባ መለያ · Back-office sign-in</p>
          <h1 className="am mt-3 text-2xl font-semibold text-green-900">የአስተዳደሪ ትኩረት መዝገብ</h1>
          <p className="mt-2 font-serif text-lg italic text-ink-soft">
            Enter the admin passphrase from your environment
          </p>

          <form onSubmit={login} className="mt-7">
            <label className="block">
              <span className="caption">ADMIN_TOKEN</span>
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="current-password"
                className="num mt-2 w-full border border-rule bg-paper px-4 py-3 text-[15px] focus:border-green-700 focus:outline-none"
                placeholder="••••••••••••"
              />
            </label>
            <button
              type="submit"
              className="mt-4 border border-green-700 bg-green-700 px-7 py-3.5 text-panel transition-colors hover:bg-green-900"
            >
              <span className="am text-[15px]">ግባ</span>
              <span className="caption ml-2 text-panel/75">Enter</span>
            </button>
          </form>

          {tokenError && (
            <div role="alert" className="mt-5 border-l-[3px] border-stamp bg-stamp-soft/45 px-4 py-3">
              <p className="caption text-stamp">ተከልክሏል · Rejected</p>
              <p className="mt-1.5 text-[14.5px]">That passphrase was not accepted.</p>
              {demoHint && (
                <p className="num mt-1 text-[13px] text-ink-soft">
                  Demo fallback: <span className="text-stamp">fayda-demo-admin</span>
                </p>
              )}
            </div>
          )}

          <p className="caption mt-6">
            Set ADMIN_TOKEN in .env to change this. Token lives in env only — never in the repo.
          </p>
        </div>
      </div>
    );
  }

  // ── Dashboard ───────────────────────────────────────────────────────────
  return (
    <div className="mx-auto max-w-[80rem] px-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
        <div>
          <p className="caption">የትኩረት ተቋም · Back office</p>
          <h1 className="am mt-2 text-[1.9rem] font-semibold leading-tight text-green-900">
            የትኩረትና የማህበረ መዝገብ
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {(["tickets", "audit"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-5 py-3 transition-colors ${
                tab === t
                  ? "border border-green-700 bg-green-700 text-panel"
                  : "border border-rule-strong bg-panel hover:border-green-700"
              }`}
            >
              <span className="am text-[14.5px]">{t === "tickets" ? "ትኩረቶች" : "የማህበረ መዝገብ"}</span>
              <span className={`caption ml-2 ${tab === t ? "text-panel/75" : ""}`}>
                {t === "tickets" ? "Tickets" : "Audit"}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/admin/logout", { method: "POST" });
              setAuth("out");
            }}
            className="border border-rule-strong px-5 py-3 transition-colors hover:border-stamp hover:text-stamp"
          >
            <span className="caption">Sign out</span>
          </button>
        </div>
      </div>

      {actionError && (
        <p className="caption mt-4 border-l-[3px] border-stamp bg-stamp-soft/40 px-4 py-2 text-stamp">
          {actionError}
        </p>
      )}

      {tab === "tickets" && (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            {(["all", "open", "triaged", "resolved"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`flex items-baseline gap-2 border px-4 py-2.5 transition-colors ${
                  filter === f
                    ? "border-green-700 bg-green-100/70"
                    : "border-rule-strong bg-panel hover:border-green-700"
                }`}
              >
                <span className="am text-[14px] text-green-900">
                  {f === "all" ? "ሁሉም" : STATUS_LABEL[f].am}
                </span>
                <span className="caption">{f === "all" ? "All" : STATUS_LABEL[f].en}</span>
                <span className="num text-[13px] text-stamp">{counts[f]}</span>
              </button>
            ))}
          </div>

          <div className="thin-scroll mt-5 overflow-x-auto border border-rule bg-panel">
            <table className="w-full min-w-[54rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-rule-strong bg-paper-deep/70">
                  {["Ref", "ክፍልተኛ · Category", "ርዕስ · Subject", "ቋንቋ", "አደጋ", "ቀን · Created", "ሁኔታ · Status"].map(
                    (h) => (
                      <th key={h} className="caption px-4 py-3 align-bottom">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {tickets === null && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center">
                      <span className="caption animate-pulse">በመጫን ላይ · Loading…</span>
                    </td>
                  </tr>
                )}
                {tickets !== null && visible.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <p className="am text-[15px] text-ink">ምንም ትኩረት አልተገኘም።</p>
                      <p className="caption mt-1.5">No tickets in this view — the queue is clear.</p>
                    </td>
                  </tr>
                )}
                {visible.map((t, i) => (
                  <TicketRow
                    key={t.ref}
                    t={t}
                    i={i}
                    reduce={!!reduce}
                    expanded={expanded === t.ref}
                    onToggle={() => setExpanded(expanded === t.ref ? null : t.ref)}
                    onStatus={(s) => setStatus(t.ref, s)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "audit" && (
        <>
          <div className="mt-6 flex items-baseline justify-between">
            <p className="caption">የማህበረ መዝገብ · Audit trail — redacted at write time</p>
            <p className="num text-[13px] text-ink-soft">{logs?.length ?? 0} events</p>
          </div>

          <div className="thin-scroll mt-4 overflow-x-auto border border-rule bg-panel">
            <table className="w-full min-w-[52rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-rule-strong bg-paper-deep/70">
                  {["#", "ጊዜ · Time", "Action", "ውጤት · Outcome", "ተጠቃሚ · Actor", "Request", "ዝርዝር · Detail"].map(
                    (h) => (
                      <th key={h} className="caption px-4 py-3 align-bottom">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {logs === null && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center">
                      <span className="caption animate-pulse">በመጫን ላይ · Loading…</span>
                    </td>
                  </tr>
                )}
                {logs !== null && logs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <p className="am text-[15px] text-ink">የማህበረ ምዝገባ አልተገኘም።</p>
                      <p className="caption mt-1.5">No audit events recorded yet.</p>
                    </td>
                  </tr>
                )}
                {logs?.map((l, i) => (
                  <tr key={l.id} className="border-b border-rule align-top hover:bg-paper/70">
                    <td className="num px-4 py-3 text-[13px] text-ink-faint">
                      <MotionRow index={i}>{String(l.id).padStart(4, "0")}</MotionRow>
                    </td>
                    <td className="num px-4 py-3 text-[13px] text-ink">
                      {new Date(l.at).toISOString().replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="num px-4 py-3 text-[13.5px] text-green-900">{l.action}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`caption ${
                          l.outcome === "ok"
                            ? "text-green-700"
                            : l.outcome === "denied"
                              ? "text-stamp"
                              : "text-ink-soft"
                        }`}
                      >
                        {l.outcome}
                      </span>
                    </td>
                    <td className="num px-4 py-3 text-[13px] text-ink-soft">{l.actorFp ?? "—"}</td>
                    <td className="num px-4 py-3 text-[13px] text-ink-soft">{l.requestId ?? "—"}</td>
                    <td className="max-w-[22rem] px-4 py-3">
                      <span className="num block break-all text-[12.5px] leading-relaxed text-ink-soft">
                        {l.detail ? JSON.stringify(l.detail) : "—"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="caption mt-4">
            Contract: claim keys are recorded, claim values are not. Actors are fingerprinted —
            no name, phone, email, subject or token ever reaches this table.
          </p>
        </>
      )}
    </div>
  );
}

function TicketRow({
  t,
  i,
  reduce,
  expanded,
  onToggle,
  onStatus,
}: {
  t: Ticket;
  i: number;
  reduce: boolean;
  expanded: boolean;
  onToggle: () => void;
  onStatus: (s: string) => void;
}) {
  return (
    <>
      <motion.tr
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, delay: Math.min(i * 0.03, 0.35), ease: [0.22, 0.61, 0.36, 1] }}
        onClick={onToggle}
        className="cursor-pointer border-b border-rule align-top hover:bg-paper/70"
      >
        <td className="num px-4 py-3.5 text-[13.5px] font-medium text-green-900">{t.ref}</td>
        <td className="px-4 py-3.5 text-[13.5px] text-ink">
          <span className="am block leading-snug">{t.category}</span>
        </td>
        <td className="max-w-[24rem] px-4 py-3.5 text-[14px] text-ink">
          <span className="line-clamp-2">{t.subject}</span>
        </td>
        <td className="px-4 py-3.5">
          <span className="caption">{t.locale === "am" ? "አማ" : "EN"}</span>
        </td>
        <td className="px-4 py-3.5">
          <span
            className={`caption ${
              t.priority === "high" ? "text-stamp" : "text-ink-soft"
            }`}
          >
            {t.priority}
          </span>
        </td>
        <td className="num px-4 py-3.5 text-[13px] text-ink-soft">
          {new Date(t.createdAt).toISOString().replace("T", " ").slice(0, 16)}
        </td>
        <td className="px-4 py-3.5">
          <span
            className={`inline-block border px-2.5 py-1 ${
              t.status === "resolved"
                ? "border-green-700 text-green-700"
                : t.status === "triaged"
                  ? "border-rule-strong text-ink"
                  : "border-stamp/70 text-stamp"
            }`}
          >
            <span className="caption" style={{ color: "inherit" }}>
              {STATUS_LABEL[t.status]?.en ?? t.status}
            </span>
          </span>
        </td>
      </motion.tr>

      {expanded && (
        <tr className="border-b border-rule bg-paper/80">
          <td colSpan={7} className="px-4 py-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_18rem]">
              <div>
                <p className="caption">ሙሉ መልእክት · Full message (redacted on write)</p>
                <p className="am mt-2 max-w-3xl whitespace-pre-wrap border-l-[3px] border-green-700 bg-panel px-4 py-3 text-[14.5px] leading-[1.9] text-ink">
                  {t.body}
                </p>
                <p className="caption mt-3">
                  Requester · <span className="num">{t.requesterFp ?? "anonymous"}</span>
                </p>
              </div>
              <div>
                <p className="caption">ሁኔታ መቀየር · Transition</p>
                <div className="mt-2 flex flex-col gap-2">
                  {(["open", "triaged", "resolved"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={t.status === s}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatus(s);
                      }}
                      className={`flex items-baseline justify-between border px-3.5 py-2.5 transition-colors ${
                        t.status === s
                          ? "border-green-700 bg-green-100/70"
                          : "border-rule-strong bg-panel hover:border-green-700"
                      }`}
                    >
                      <span className="am text-[14px] text-green-900">{STATUS_LABEL[s].am}</span>
                      <span className="caption">{t.status === s ? "current" : "move"}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
