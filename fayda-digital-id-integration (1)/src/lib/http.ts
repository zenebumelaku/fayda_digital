import type { NextRequest } from "next/server";

/**
 * Origin of the *browser-facing* app, derived from the incoming request rather
 * than from process.env. Behind a reverse proxy (the preview does this) the
 * server's own bind address is not the address the user's browser can reach, so
 * `req.nextUrl.origin` is wrong — honour the forwarding headers instead.
 */
export function requestOrigin(req: NextRequest): string {
  const proto =
    req.headers.get("x-forwarded-proto") ??
    (req.nextUrl.protocol === "https:" ? "https" : "http");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host) return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
  return req.nextUrl.origin;
}

/** Build an absolute, same-origin redirect target for a path like `/profile`. */
export function redirectTo(req: NextRequest, path: string): URL {
  return new URL(path, requestOrigin(req));
}
