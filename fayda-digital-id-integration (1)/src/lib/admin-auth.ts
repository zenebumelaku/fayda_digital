import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

/**
 * Back-office gate.
 *
 * The passphrase lives in env only. When the operator has not set one, the demo
 * falls back to a documented value so the dashboard is reachable in preview —
 * the README flags this as a demo-only convenience.
 */
export const DEMO_ADMIN_TOKEN = "fayda-demo-admin";
const COOKIE = "fayda_admin_session";

export function expectedAdminToken(): string {
  return process.env.ADMIN_TOKEN || DEMO_ADMIN_TOKEN;
}

export async function isAdmin(): Promise<boolean> {
  const jar = await cookies();
  return jar.get(COOKIE)?.value === expectedAdminToken();
}

export async function requireAdmin(): Promise<NextResponse | null> {
  if (await isAdmin()) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

export async function adminLogin(token: string): Promise<boolean> {
  if (!token || token !== expectedAdminToken()) return false;
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.APP_BASE_URL?.startsWith("https://") ?? false,
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return true;
}

export async function adminLogout(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function clientHeaders(req: NextRequest): Record<string, string> {
  return { "content-type": "application/json", cookie: req.headers.get("cookie") ?? "" };
}
