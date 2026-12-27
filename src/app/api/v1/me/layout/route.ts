import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import type { Json } from "@/lib/db/types";
import { myWorkSchema, overviewSchema } from "@/lib/shared/dashboard-widgets";

/**
 * My own arrangement: project tab order and the project overview's widgets (the same on
 * every project), and My work's widgets. null means the standard one.
 */
export const GET = route({}, async ({ db, user }) => {
  const { data, error } = await db.from("ui_layouts").select("project_tabs,project_overview,my_work").eq("user_id", user.id).maybeSingle();
  if (error) throw fromDbError(error);
  return { project_tabs: data?.project_tabs ?? null, project_overview: data?.project_overview ?? null, my_work: data?.my_work ?? null };
});

const body = z
  .object({
    /** Tab slugs in my order ("" is Overview). null: back to the standard order. */
    project_tabs: z.array(z.string().regex(/^[a-z-]{0,30}$/)).max(30).nullable().optional(),
    /** null: back to the standard overview. */
    project_overview: overviewSchema.nullable().optional(),
    /** null: back to the standard My work. */
    my_work: myWorkSchema.nullable().optional(),
  })
  .strict()
  .refine((b) => b.project_tabs !== undefined || b.project_overview !== undefined || b.my_work !== undefined, "Nothing to change");

/** Change part of my arrangement; the other part stays. */
export const PATCH = route({ body }, async ({ db, user, body }) => {
  const patch: { project_tabs?: string[] | null; project_overview?: Json | null; my_work?: Json | null } = {};
  if (body.my_work !== undefined) patch.my_work = body.my_work as Json | null;
  if (body.project_tabs !== undefined) patch.project_tabs = body.project_tabs;
  if (body.project_overview !== undefined) patch.project_overview = body.project_overview as Json | null;
  const { data, error } = await db
    .from("ui_layouts")
    .upsert({ user_id: user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
    .select("project_tabs,project_overview,my_work")
    .single();
  if (error) throw fromDbError(error);
  return { project_tabs: data.project_tabs, project_overview: data.project_overview, my_work: data.my_work };
});
