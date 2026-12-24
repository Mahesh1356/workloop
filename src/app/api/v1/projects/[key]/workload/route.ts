import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { keyParams, resolveProject } from "../../_lib/project";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const query = z.object({ from: plainDate, to: plainDate });

/**
 * What the Workload view needs besides the tickets: everyone's capacity in this project,
 * time off between two dates, and the people added to the project (directly or through a team).
 */
export const GET = route({ params: keyParams, query }, async ({ db, params, query: q }) => {
  if (q.to < q.from) throw badRequest("The end date is before the start date");
  const ref = await resolveProject(db, params.key);
  const [capacity, members, permsRes] = await Promise.all([
    db.from("capacity").select("id,user_id,sprint_id,points,hours,version").eq("project_id", ref.id),
    db.from("project_members").select("user_id,team_id,team:teams(team_members(user_id))").eq("project_id", ref.id),
    db.rpc("my_project_permissions", { p_project: ref.id }),
  ]);
  const perms = (permsRes.data as string[] | null) ?? [];
  const caps = must(capacity);
  const rows = must(members) as unknown as { user_id: string | null; team: { team_members: { user_id: string }[] } | null }[];
  const ids = new Set<string>();
  for (const m of rows) {
    if (m.user_id) ids.add(m.user_id);
    for (const t of m.team?.team_members ?? []) ids.add(t.user_id);
  }
  const timeOff = must(
    await db.from("time_off").select("id,user_id,starts_on,ends_on,note").lte("starts_on", q.to).gte("ends_on", q.from).order("starts_on").limit(2000),
  );
  return {
    capacity: caps.map((c) => ({ ...c, points: c.points == null ? null : Number(c.points), hours: c.hours == null ? null : Number(c.hours) })),
    time_off: timeOff,
    member_ids: [...ids],
    can_set_capacity: perms.includes("sprints.manage") || perms.includes("project.members"),
  };
});
