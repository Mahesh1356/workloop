import { z } from "zod";
import { route, must } from "@/lib/api/route";

const query = z.object({
  actor: z.uuid().optional(),
  entity: z.string().regex(/^[a-z_]{2,40}$/).optional(),
  project: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  before: z.iso.datetime({ offset: true }).optional(),
  before_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The workspace activity log, newest first, filtered and paged in Postgres (admins). */
export const GET = route({ auth: "admin", query, perm: "activity.view" }, async ({ db, query }) => {
  const res = must(
    await db.rpc("admin_activity", {
      p_actor: query.actor,
      p_entity_type: query.entity,
      p_project: query.project,
      p_from: query.from,
      p_to: query.to,
      p_before: query.before,
      p_before_id: query.before_id,
      p_limit: query.limit ?? 50,
    }),
  );
  return res;
});
