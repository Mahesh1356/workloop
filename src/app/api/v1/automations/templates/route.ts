import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError } from "@/lib/api/errors";
import { TEMPLATES, outlineOf, templateOutline } from "@/lib/shared/automations/templates";
import type { FlowGraph } from "@/lib/shared/automations/graph";

/** The templates gallery: built-in flows, then ones teams saved. */
export const GET = route({}, async ({ db }) => {
  const saved = await db.from("automation_templates").select("id,name,description,source_project_id,created_by,created_at,graph").order("created_at", { ascending: false }).limit(100);
  if (saved.error) throw fromDbError(saved.error);
  return {
    built_in: TEMPLATES.map((t) => ({ key: t.key, name: t.name, description: t.description, category: t.category, ...templateOutline(t) })),
    saved: (saved.data ?? []).map((t) => ({ ...t, steps: ((t.graph as { nodes?: unknown[] } | null)?.nodes ?? []).length, ...outlineOf(t.graph as FlowGraph | null), graph: undefined })),
  };
});

/** Delete a saved template (its maker or an admin). */
export const DELETE = route({ query: z.object({ id: z.uuid() }) }, async ({ db, query }) => {
  const r = await db.from("automation_templates").delete().eq("id", query.id).select("id");
  if (r.error) throw fromDbError(r.error);
  if (!r.data?.length) throw new ApiError("not_found", "Template not found, or it isn't yours to delete");
  return { ok: true };
});
