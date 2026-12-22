import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound, fromDbError } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";

const params = z.object({ id: z.uuid() });
const SELECT = "id,project_id,name,repo_full_name,move_to_done_on_merge,done_on_fixes_commit,version,created_at,updated_at";

const body = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().max(120).nullable().optional(),
  move_to_done_on_merge: z.boolean().optional(),
  done_on_fixes_commit: z.boolean().optional(),
});

/** Change a connection's label or automation toggles (project admins; RLS hides it from everyone else). */
export const PATCH = route({ params, body }, async ({ db, params: p, body: b }) => {
  const { version, ...rest } = b;
  const patch: Record<string, unknown> = {};
  if (rest.name !== undefined) patch.name = rest.name || null;
  if (rest.move_to_done_on_merge !== undefined) patch.move_to_done_on_merge = rest.move_to_done_on_merge;
  if (rest.done_on_fixes_commit !== undefined) patch.done_on_fixes_commit = rest.done_on_fixes_commit;
  const connection = await updateVersioned(db, "github_connections", p.id, version, patch, SELECT);
  return { connection };
});

/** Remove a connection. Linked refs stay on the tickets; new deliveries get 404. */
export const DELETE = route({ params }, async ({ db, params: p }) => {
  const { data, error } = await db.from("github_connections").delete().eq("id", p.id).select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw notFound("Connection not found");
  return { ok: true };
});
