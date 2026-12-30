import "server-only";
import type { McpAuth } from "@/lib/server/mcp-auth";
import { createServiceClient } from "@/lib/server/supabase";
import { LISTS } from "./catalog";
import { aiAppFromName, type AiApp } from "./buckets";
import { markActive, scheduleUsageFlush, track, type UsageEvent } from "./track";

/** Connected app id → which AI app it is. Names rarely change; the cache is small. */
const appCache = new Map<string, AiApp>();

/** Which AI app made an AI-connection request, from a fixed list (never its name). */
export async function aiAppOf(auth: Pick<McpAuth, "via" | "tokenId">): Promise<AiApp> {
  if (auth.via === "token") return "personal_token";
  const cached = appCache.get(auth.tokenId);
  if (cached) return cached;
  const { data } = await createServiceClient().from("oauth_grants").select("app_name").eq("id", auth.tokenId).maybeSingle();
  const app = aiAppFromName(data?.app_name);
  if (appCache.size > 1000) appCache.clear();
  appCache.set(auth.tokenId, app);
  return app;
}

const TOOLS = new Set<string>(LISTS.mcp_tool);

/** Count one AI-connection call: the app, the tools it used, and the person as active on AI. Never throws. */
export async function countAiRequest(auth: McpAuth, toolNames: string[]): Promise<void> {
  try {
    const app = await aiAppOf(auth);
    const events: UsageEvent[] = [{ event: "ai_request", source: "ai", detail: app }];
    for (const name of toolNames) events.push({ event: "mcp_tool_used", source: "ai", detail: TOOLS.has(name) ? name : "other" });
    track(events);
    markActive(auth.user.id, "ai");
    scheduleUsageFlush();
  } catch (e) {
    console.error("[usage] AI counting failed:", e);
  }
}
