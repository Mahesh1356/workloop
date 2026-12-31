import { z } from "zod";
import { route } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";
import { idParams, plainDate, planningError } from "../../_lib/planning";

const body = z.object({ start_date: plainDate.optional(), end_date: plainDate.optional() }).optional().default({});

/** Start a planned sprint. Only one sprint can run per project (friendly 409). */
export const POST = route({ usage: "sprint_started", params: idParams, body }, async ({ db, params, body: b }) => {
  const r = await db.rpc("planning_start_sprint", {
    p_sprint: params.id,
    ...(b.start_date ? { p_start: b.start_date } : {}),
    ...(b.end_date ? { p_end: b.end_date } : {}),
  });
  if (r.error) {
    if (r.error.code === "23505") throw conflict("Another sprint is already running. Complete it before starting this one.");
    throw planningError(r.error);
  }
  return { sprint: r.data };
});
