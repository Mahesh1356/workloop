import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, loadProject, plainDate, requireEditor, rpcData } from "../../../sprints/_lib/planning";

/** Milestones with progress (milestone_progress view) and linked epics. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const project = await loadProject(db, params.key);
  const milestones = rpcData(await db.rpc("planning_milestones", { p_project: project.id }));
  return { project, milestones };
});

const body = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  description: z.string().trim().max(5000).nullable().optional(),
  target_date: plainDate.nullable().optional(),
  state: z.enum(["open", "done", "cancelled"]).optional(),
});

export const POST = route({ usage: "milestone_created", params: keyParams, body }, async ({ db, params, body: b }) => {
  const project = await loadProject(db, params.key);
  requireEditor(project, "You don't have permission to edit milestones in this project");
  const milestone = must(
    await db
      .from("milestones")
      .insert({ project_id: project.id, name: b.name, description: b.description || null, target_date: b.target_date ?? null, state: b.state ?? "open" })
      .select("*")
      .single(),
  );
  return Response.json({ milestone }, { status: 201 });
});
