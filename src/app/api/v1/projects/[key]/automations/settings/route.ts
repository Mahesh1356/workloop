import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { needManage } from "@/lib/server/automations/store";
import { keyParams, resolveProject } from "../../../_lib/project";

/** Pause or resume every flow in the project at once (a switch for emergencies). */
export const PATCH = route({ params: keyParams, body: z.object({ paused: z.boolean() }) }, async ({ db, params, body, service }) => {
  const p = await resolveProject(db, params.key);
  await needManage(db, p.id);
  // projects.update needs project settings rights; this switch only needs the automations permission.
  const r = await service().from("projects").update({ automations_paused: body.paused }).eq("id", p.id).select("automations_paused").single();
  if (r.error) throw fromDbError(r.error);
  return { paused: r.data.automations_paused };
});
