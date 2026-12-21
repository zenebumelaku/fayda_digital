import { db } from "@/db";
import { tickets } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { redact, fingerprint } from "@/lib/redact";

export type TicketStatus = "open" | "triaged" | "resolved";

export type CreateTicketInput = {
  subject: string;
  body: string;
  locale: "am" | "en";
  category?: string;
  /** Raw pairwise sub — fingerprinted, never stored. */
  requesterSub?: string | null;
  priority?: "low" | "normal" | "high";
};

/** Reference format: TK-2026-0001 — readable over a phone, like a paper stub. */
async function nextRef(): Promise<string> {
  const year = new Date().getFullYear();
  const rows = await db.select({ ref: tickets.ref }).from(tickets).orderBy(desc(tickets.id)).limit(1);
  const last = rows[0]?.ref;
  const seq = last && last.includes(`-${year}-`) ? Number(last.split("-").pop()) + 1 : 1;
  return `TK-${year}-${String(seq).padStart(4, "0")}`;
}

export async function createTicket(input: CreateTicketInput) {
  const ref = await nextRef();
  const [row] = await db
    .insert(tickets)
    .values({
      ref,
      status: "open",
      priority: input.priority ?? "normal",
      locale: input.locale,
      category: input.category ?? "general",
      subject: redact(input.subject) as string,
      body: redact(input.body) as string,
      requesterFp: input.requesterSub ? fingerprint(input.requesterSub) : null,
    })
    .returning();
  return row;
}

export async function listTickets(status?: string) {
  const q = db.select().from(tickets).orderBy(desc(tickets.createdAt));
  if (status && status !== "all") return q.where(eq(tickets.status, status));
  return q;
}

export async function updateTicket(
  ref: string,
  patch: Partial<{ status: TicketStatus; assignee: string | null; resolution: string | null }>,
) {
  const [row] = await db
    .update(tickets)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(tickets.ref, ref))
    .returning();
  return row;
}
