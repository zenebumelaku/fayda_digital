import { NextResponse } from "next/server";
import { adminLogout } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST() {
  await adminLogout();
  await audit({ action: "admin.logout", outcome: "ok" });
  return NextResponse.json({ ok: true });
}
