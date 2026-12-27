import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";

const body = z.object({ kind: z.enum(["project", "space", "form", "board"]), id: z.uuid() }).strict();

/** Remember that I opened a project, doc space or form (my 20 latest per kind are kept). */
export const POST = route({ body }, async ({ db, body }) => {
  const { error } = await db.rpc("touch_recent", { p_kind: body.kind, p_target: body.id });
  if (error) throw fromDbError(error);
  return { ok: true };
});
