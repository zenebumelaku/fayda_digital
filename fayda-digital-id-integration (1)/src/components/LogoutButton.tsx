"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await fetch("/api/auth/logout", { method: "POST" });
          const data = (await res.json()) as { next?: string };
          router.push(data.next ?? "/");
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
      className="inline-flex items-center gap-3 border border-rule-strong px-6 py-3.5 transition-colors hover:border-stamp hover:text-stamp disabled:opacity-60"
    >
      <span className="am text-[15px]">{busy ? "ይወጣል…" : "ውጣ"}</span>
      <span className="caption">{busy ? "Signing out" : "Sign out"}</span>
    </button>
  );
}
