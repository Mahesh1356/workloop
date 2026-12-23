import "server-only";
import type { NextRequest } from "next/server";
import { appUrl, requestOrigin } from "@/lib/server/app-url";

/** Public base URL for webhook and chat-app addresses: the site address (see app-url.ts), else the request's own origin. */
export async function publicOrigin(req: NextRequest): Promise<string> {
  return (await appUrl()) ?? requestOrigin(req) ?? req.nextUrl.origin;
}

export function payloadUrl(origin: string, connectionId: string, provider: string = "github"): string {
  return `${origin}/api/v1/integrations/${provider === "bitbucket" ? "bitbucket" : "github"}/webhook/${connectionId}`;
}
