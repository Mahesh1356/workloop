import { after } from "next/server";
import { maybePurgeTrash } from "@/lib/server/trash";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, conflict } from "@/lib/api/errors";
import { projectKey } from "@/lib/shared/schemas";
import { NextResponse } from "next/server";
import { hexColor, iconName, pointScale } from "./_lib/project";

const listQuery = z.object({
  include_archived: z.enum(["1", "0"]).optional(),
  /** view=overview adds counts, lead name and trashed projects (for their admins). */
  view: z.enum(["overview"]).optional(),
});

/** Projects I can see, with my effective role, in one query (RLS filters the rows). */
export const GET = route({ query: listQuery }, async ({ db, query, user }) => {
  if (query.view === "overview") {
    // No-cron fallback: an admin looking at trashed projects also clears old trash.
    if (user.role === "owner" || user.role === "admin") after(maybePurgeTrash);
    const projects = must(await db.rpc("projects_overview"));
    return { projects };
  }
  const projects = must(await db.rpc("my_projects", { p_include_archived: query.include_archived === "1" }));
  return { projects };
});

const createBody = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  key: projectKey,
  description: z.string().trim().max(5000).nullish(),
  icon: iconName.nullish(),
  color: hexColor.nullish(),
  visibility: z.enum(["private", "workspace"]).default("workspace"),
  method: z.enum(["scrum", "kanban"]).default("scrum"),
  estimate_type: z.enum(["points", "none"]).default("points"),
  point_scale: pointScale.optional(),
  sprint_days: z.number().int().min(1).max(60).optional(),
  lead_id: z.uuid().nullish(),
});

/** Create a project with default types and statuses (rpc create_project, runs as the caller). */
export const POST = route({ usage: "project_created", auth: "member", body: createBody }, async ({ db, body }) => {
  const payload = { ...body, point_scale: body.point_scale ? [...body.point_scale].sort((a, b) => a - b) : undefined };
  const { data, error } = await db.rpc("create_project", { p: payload });
  if (error) {
    if (error.code === "23505") throw conflict(`The key ${body.key} is already used by another project. Try a different one.`);
    if (error.code === "23503") throw new ApiError("bad_request", "The chosen lead is not a person in this workspace");
    throw error;
  }
  return NextResponse.json({ project: data }, { status: 201 });
});
