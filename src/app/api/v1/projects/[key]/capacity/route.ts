import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { keyParams, resolveProject } from "../../_lib/project";

const amount = z.number().min(0).max(100000).nullable();
const body = z.object({
  user_id: z.uuid(),
  /** Leave out (or null) for the person's usual capacity in every sprint (every week without sprints). */
  sprint_id: z.uuid().nullable().optional(),
  points: amount,
  hours: amount,
});

/**
 * Set one person's capacity in this project, for every sprint or for one sprint.
 * Sending no points and no hours removes it. Needs "Manage sprints" or "Manage members".
 */
export const PUT = route({ params: keyParams, body }, async ({ db, params, body: b }) => {
  const ref = await resolveProject(db, params.key);
  let q = db.from("capacity").select("id").eq("project_id", ref.id).eq("user_id", b.user_id);
  q = b.sprint_id ? q.eq("sprint_id", b.sprint_id) : q.is("sprint_id", null);
  const existing = must(await q.limit(1)).at(0);
  if (b.points == null && b.hours == null) {
    if (existing) {
      const del = await db.from("capacity").delete().eq("id", existing.id).select("id");
      if (del.error) throw fromDbError(del.error);
      if (!del.data?.length) throw fromDbError({ code: "42501", message: "You don't have permission to change capacity" });
    }
    return { capacity: null };
  }
  const row = { project_id: ref.id, user_id: b.user_id, sprint_id: b.sprint_id ?? null, points: b.points, hours: b.hours };
  const r = existing
    ? await db.from("capacity").update({ points: b.points, hours: b.hours }).eq("id", existing.id).select("id,user_id,sprint_id,points,hours,version").maybeSingle()
    : await db.from("capacity").insert(row).select("id,user_id,sprint_id,points,hours,version").maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw fromDbError({ code: "42501", message: "You don't have permission to change capacity" });
  return { capacity: { ...r.data, points: r.data.points == null ? null : Number(r.data.points), hours: r.data.hours == null ? null : Number(r.data.hours) } };
});
