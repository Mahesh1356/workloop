import { z } from "zod";
import { route } from "@/lib/api/route";
import { idParams, rpcData } from "../../_lib/planning";

const body = z.object({ target: z.union([z.uuid(), z.literal("new"), z.literal("backlog"), z.null()]).optional() });

/**
 * Complete the running sprint. Unfinished tickets move to `target`:
 * a planned sprint id, "new" (creates the next sprint first) or null/"backlog".
 */
export const POST = route({ usage: "sprint_completed", params: idParams, body }, async ({ db, params, body: b }) =>
  rpcData(await db.rpc("planning_complete_sprint", { p_sprint: params.id, ...(b.target ? { p_target: b.target } : {}) })),
);
