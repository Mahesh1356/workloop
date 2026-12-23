import "server-only";
import type { NextRequest } from "next/server";
import { env } from "@/lib/server/env";

/** Public base URL for webhook payload URLs: APP_URL when set, else the request's own origin. */
export function publicOrigin(req: NextRequest): string {
  if (env.appUrl) {
    const u = env.appUrl.startsWith("http") ? env.appUrl : `https://${env.appUrl}`;
    return u.replace(/\/+$/, "");
  }
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function payloadUrl(req: NextRequest, connectionId: string, provider: string = "github"): string {
  return `${publicOrigin(req)}/api/v1/integrations/${provider === "bitbucket" ? "bitbucket" : "github"}/webhook/${connectionId}`;
}
