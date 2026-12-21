import { NextResponse } from "next/server";
import { destroySession } from "@/lib/oidc/session";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** POST /api/auth/logout — destroys the server session and clears the cookie. */
export async function POST() {
  await destroySession();
  await audit({ action: "auth.logout", outcome: "ok", detail: {} });
  return NextResponse.json({ ok: true, next: "/" });
}
