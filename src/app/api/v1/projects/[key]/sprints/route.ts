import { z } from "zod";
import { route } from "@/lib/api/route";
import { keyParams, loadProject, plainDate, rpcData } from "../../../sprints/_lib/planning";

/** All sprints (active, planned, closed) with progress, plus velocity of the last 6 closed sprints. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const project = await loadProject(db, params.key);
  const data = rpcData(await db.rpc("planning_sprints", { p_project: project.id })) as Record<string, unknown>;
  return { project, ...data };
});

const body = z.object({
  name: z.string().trim().max(120).optional(),
  goal: z.string().trim().max(2000).optional(),
  start_date: plainDate.optional(),
  end_date: plainDate.optional(),
  capacity_points: z.number().int().min(0).max(100000).nullable().optional(),
});

/** Create a sprint. Defaults: "<KEY> Sprint N", starting next week start (or after the last planned sprint). */
export const POST = route({ usage: "sprint_created", params: keyParams, body }, async ({ db, params, body: b }) => {
  const project = await loadProject(db, params.key);
  const sprint = rpcData(await db.rpc("planning_create_sprint", { p_project: project.id, p: b }));
  return Response.json({ sprint }, { status: 201 });
});
