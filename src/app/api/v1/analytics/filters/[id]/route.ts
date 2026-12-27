import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { filterSchema } from "@/lib/shared/analytics-filter";
import { FILTER_COLS } from "../../_lib";

const params = z.object({ id: z.uuid() });

/** Rename a saved filter or change what it filters. */
export const PATCH = route(
  { auth: "member", perm: "dashboard.view", params, body: z.object({ version, name: z.string().trim().min(1).max(80).optional(), filter: filterSchema.optional() }) },
  async ({ db, params, body }) => {
    const patch: { name?: string; filter?: never } = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.filter !== undefined) patch.filter = body.filter as never;
    const filter = await updateVersioned(db, "analytics_filters", params.id, body.version, patch, FILTER_COLS);
    return { filter };
  },
);

/** Delete a saved filter. */
export const DELETE = route({ auth: "member", perm: "dashboard.view", params }, async ({ db, params }) => {
  const { data, error } = await db.from("analytics_filters").delete().eq("id", params.id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("Filter not found");
  return { ok: true };
});
