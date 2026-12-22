import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { updateVersioned } from "@/lib/api/versioned";
import { badRequest, conflict, forbidden } from "@/lib/api/errors";
import type { Database } from "@/lib/db/types";
import { dayToTs, idParams, plainDate, one } from "../_lib/planning";

/** One sprint. */
export const GET = route({ params: idParams }, async ({ db, params }) => {
  const sprint = one(await db.from("sprints").select("*").eq("id", params.id).single(), "Sprint not found");
  return { sprint };
});

const body = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(1).max(120).optional(),
  goal: z.string().trim().max(2000).nullable().optional(),
  start_date: plainDate.nullable().optional(),
  end_date: plainDate.nullable().optional(),
  capacity_points: z.number().int().min(0).max(100000).nullable().optional(),
});

/** Edit a sprint (versioned). */
export const PATCH = route({ params: idParams, body }, async ({ db, params, body: b }) => {
  const patch: Database["public"]["Tables"]["sprints"]["Update"] = {};
  if (b.name !== undefined) patch.name = b.name;
  if (b.goal !== undefined) patch.goal = b.goal || null;
  if (b.start_date !== undefined) patch.start_at = b.start_date ? dayToTs(b.start_date) : null;
  if (b.end_date !== undefined) patch.end_at = b.end_date ? dayToTs(b.end_date) : null;
  if (b.capacity_points !== undefined) patch.capacity_points = b.capacity_points;
  if (b.start_date && b.end_date && b.end_date < b.start_date) throw badRequest("The end date is before the start date");
  const sprint = await updateVersioned(db, "sprints", params.id, b.version, patch);
  return { sprint };
});

/** Delete a planned sprint; its tickets go back to the backlog. */
export const DELETE = route({ params: idParams }, async ({ db, params }) => {
  const s = one(await db.from("sprints").select("id,project_id,state").eq("id", params.id).single(), "Sprint not found");
  if (s.state !== "planned") throw conflict("Only a planned sprint can be deleted");
  const role = (await db.rpc("my_project_role", { p_project: s.project_id })).data;
  if (role !== "admin" && role !== "member") throw forbidden("You don't have permission to delete sprints in this project");
  must(await db.from("sprints").delete().eq("id", s.id).select("id").maybeSingle());
  return { ok: true };
});
