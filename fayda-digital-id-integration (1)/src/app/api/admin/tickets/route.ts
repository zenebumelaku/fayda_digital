import { NextRequest, NextResponse } from "next/server";
import { listTickets } from "@/lib/tickets";
import { requireAdmin } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const status = req.nextUrl.searchParams.get("status") ?? "all";
  const rows = await listTickets(status);
  return NextResponse.json({ tickets: rows });
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: { ref?: unknown; status?: unknown; assignee?: unknown; resolution?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (typeof body.ref !== "string") return NextResponse.json({ error: "missing_ref" }, { status: 400 });

  const allowed = ["open", "triaged", "resolved"];
  const status = typeof body.status === "string" && allowed.includes(body.status) ? body.status : undefined;

  const { updateTicket } = await import("@/lib/tickets");
  const row = await updateTicket(body.ref, {
    status: status as never,
    assignee: typeof body.assignee === "string" ? body.assignee : undefined,
    resolution: typeof body.resolution === "string" ? body.resolution : undefined,
  });

  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await audit({
    action: "ticket.update",
    outcome: "ok",
    detail: { ref: row.ref, status: row.status },
  });

  return NextResponse.json({ ticket: row });
}
