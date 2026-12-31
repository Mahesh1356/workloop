import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { conflict, notFound } from "@/lib/api/errors";
import { keyParams, loadProject, requireEditor, one } from "../../../../sprints/_lib/planning";

const body = z.object({
  item_ids: z.array(z.uuid()).min(1).max(500),
  sprint_id: z.uuid().nullable(),
});

/** Bulk move tickets into a sprint (or back to the backlog with sprint_id null). */
export const POST = route({ usage: "backlog_moved_to_sprint", params: keyParams, body }, async ({ db, params, body: b }) => {
  const project = await loadProject(db, params.key);
  requireEditor(project, "You don't have permission to plan sprints in this project");
  if (b.sprint_id) {
    const sprint = one(await db.from("sprints").select("id,state").eq("id", b.sprint_id).eq("project_id", project.id).single(), "Sprint not found");
    if (sprint.state === "closed") throw conflict("That sprint is already completed");
  }
  const rows = must(
    await db
      .from("work_items")
      .update({ sprint_id: b.sprint_id })
      .in("id", [...new Set(b.item_ids)])
      .eq("project_id", project.id)
      .is("deleted_at", null)
      .select("id,version,sprint_id"),
  );
  if (!rows.length) throw notFound("No matching tickets in this project");
  return { moved: rows.length, items: rows };
});
