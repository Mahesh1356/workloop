import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { uuid } from "@/lib/shared/schemas";
import { resolveProject } from "../../../../items/_lib/items";

const params = z.object({ key: z.string().regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/), id: uuid });
const body = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  shared: z.boolean().optional(),
  view_type: z.enum(["list", "board", "timeline"]).optional(),
  filters: z.record(z.string(), z.unknown()).optional(),
  columns: z.array(z.unknown()).max(50).optional(),
});
const COLS = "id,project_id,owner_id,name,shared,view_type,filters,columns,version,created_at,updated_at";

/** Only the owner can change or delete a view (RLS: owner_id = me). */
export const PATCH = route({ params, body }, async ({ db, params, body }) => {
  await resolveProject(db, params.key);
  const { version, ...patch } = body;
  const view = await updateVersioned(db, "saved_views", params.id, version, patch as never, COLS);
  return { view };
});

export const DELETE = route({ params }, async ({ db, params }) => {
  const project = await resolveProject(db, params.key);
  const rows = must(await db.from("saved_views").delete().eq("id", params.id).eq("project_id", project.id).select("id"));
  if (!rows.length) throw notFound("View not found or not yours");
  return { ok: true };
});
