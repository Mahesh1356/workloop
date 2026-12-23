import "server-only";
import { env, normalizeAppUrl } from "@/lib/server/env";
import { createServiceClient } from "@/lib/server/supabase";

export type SiteSource = "env" | "vercel" | "saved" | "none";
export type SiteInfo = { url: string | undefined; source: SiteSource };

let cache: { at: number; saved: string | null } | null = null;
const TTL = 60_000;

async function savedSiteUrl(): Promise<string | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.saved;
  try {
    const { data } = await createServiceClient().from("workspace_settings").select("site_url").eq("id", 1).maybeSingle();
    cache = { at: Date.now(), saved: (data?.site_url as string | null | undefined) ?? null };
  } catch {
    cache = { at: Date.now(), saved: null };
  }
  return cache.saved;
}

export function clearSiteUrlCache() {
  cache = null;
}

/**
 * Where Workloop's links point, in this order:
 * 1. APP_URL, when the host set it;
 * 2. on Vercel, the project's production domain (follows a custom domain after the next deploy);
 * 3. the address saved at first-run setup or confirmed by an admin (self-hosting);
 * otherwise none, and callers fall back to the request's own address.
 */
export async function siteInfo(): Promise<SiteInfo> {
  if (env.explicitAppUrl) return { url: env.explicitAppUrl, source: "env" };
  if (env.vercelProductionUrl) return { url: env.vercelProductionUrl, source: "vercel" };
  const saved = await savedSiteUrl();
  if (saved) return { url: saved, source: "saved" };
  return { url: undefined, source: "none" };
}

export async function appUrl(): Promise<string | undefined> {
  return (await siteInfo()).url;
}

/** The address a request came in on (scheme + host), as the proxy reports it. */
export function requestOrigin(req: Request): string | undefined {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const u = new URL(req.url);
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? u.protocol.replace(":", "");
  return normalizeAppUrl(host ? `${proto}://${host}` : u.origin);
}

/** Origin only ("https://work.example.com"), for the saved address. */
export function toSiteOrigin(v: string | undefined | null): string | undefined {
  const n = normalizeAppUrl(v ?? undefined);
  if (!n) return undefined;
  return new URL(n).origin;
}
