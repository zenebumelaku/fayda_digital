import { NextRequest, NextResponse } from "next/server";
import { adminLogin, DEMO_ADMIN_TOKEN, expectedAdminToken } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** POST /api/admin/login { token } */
export async function POST(req: NextRequest) {
  let body: { token?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const ok = await adminLogin(token);

  await audit({
    action: "admin.login",
    outcome: ok ? "ok" : "denied",
    detail: { reason: ok ? null : "bad_token" },
    severity: ok ? 1 : 2,
  });

  if (!ok) return NextResponse.json({ error: "bad_token" }, { status: 401 });

  return NextResponse.json({
    ok: true,
    demo: expectedAdminToken() === DEMO_ADMIN_TOKEN,
  });
}
