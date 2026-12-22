import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "../../_lib/project";

const query = z.object({
  before_at: z.iso.datetime({ offset: true }).optional(),
  before_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Recent activity for the project, newest first. Pass the last row's created_at + id to get older rows. */
export const GET = route({ params: keyParams, query }, async ({ db, params, query }) => {
  const ref = await resolveProject(db, params.key);
  const rows = must(
    await db.rpc("project_activity", {
      p_project: ref.id,
      p_before_at: query.before_at,
      p_before_id: query.before_id,
      p_limit: query.limit,
    }),
  ) as { id: string; created_at: string }[];
  const last = rows.length === query.limit ? rows[rows.length - 1] : undefined;
  return { activity: rows, next: last ? { before_at: last.created_at, before_id: last.id } : null };
});
