import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { env } from "@/lib/server/env";
import { buildReport } from "@/lib/server/usage/report";

const COLUMNS = "usage_stats_enabled,usage_stats_last_sent" as const;

/**
 * Anonymous usage statistics (WL-55), Settings → Privacy. Admins see whether it is on,
 * when it last sent, and the exact report built from today's counts so far.
 */
export const GET = route({ auth: "admin" }, async ({ db, service }) => {
  const { data, error } = await db.from("workspace_settings").select(COLUMNS).eq("id", 1).single();
  if (error) throw fromDbError(error);
  const today = new Date().toISOString().slice(0, 10);
  const preview = env.workloopSecret ? await buildReport(service(), today, env.workloopSecret).catch(() => null) : null;
  return { enabled: data.usage_stats_enabled, lastSent: data.usage_stats_last_sent, preview };
});

const body = z.object({ enabled: z.boolean() });

/** Turn statistics on or off for the whole workspace. Off also deletes every count waiting to be sent. */
export const PATCH = route({ auth: "admin", body }, async ({ db, body, service }) => {
  const { data, error } = await db.from("workspace_settings").update({ usage_stats_enabled: body.enabled }).eq("id", 1).select(COLUMNS).single();
  if (error) throw fromDbError(error);
  if (!body.enabled) {
    const cleared = await service().rpc("usage_clear", {});
    if (cleared.error) throw fromDbError(cleared.error);
  }
  return { enabled: data.usage_stats_enabled, lastSent: data.usage_stats_last_sent };
});
