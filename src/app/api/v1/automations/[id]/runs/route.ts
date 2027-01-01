import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { loadFlow } from "@/lib/server/automations/store";
import { idParam, RUN_COLS } from "../../_lib";

/** A flow's runs, newest first (kept 30 days by default). */
export const GET = route(
  {
    params: idParam,
    query: z.object({
      status: z.enum(["queued", "running", "waiting", "done", "failed", "skipped", "cancelled", "blocked"]).optional(),
      before: z.iso.datetime({ offset: true }).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  },
  async ({ db, params, query }) => {
    const flow = await loadFlow(db, params.id);
    let q = db.from("automation_runs").select(`${RUN_COLS},item:work_items(number,title)`).eq("rule_id", flow.id);
    if (query.status) q = q.eq("status", query.status);
    if (query.before) q = q.lt("created_at", query.before);
    const r = await q.order("created_at", { ascending: false }).limit(query.limit + 1);
    if (r.error) throw fromDbError(r.error);
    const rows = r.data ?? [];
    return { runs: rows.slice(0, query.limit), has_more: rows.length > query.limit };
  },
);
