import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { desc, like, or } from "drizzle-orm";
import { requireAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

/** GET /api/admin/audit?limit=100&action=auth.callback */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") ?? 100), 500);
  const action = req.nextUrl.searchParams.get("action");

  const where = action ? like(auditLogs.action, `%${action}%`) : undefined;
  const rows = await db
    .select()
    .from(auditLogs)
    .where(where ? or(where) : undefined)
    .orderBy(desc(auditLogs.at))
    .limit(limit);

  return NextResponse.json({ logs: rows });
}
