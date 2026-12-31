import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";
import { projectKey } from "@/lib/shared/schemas";
import { keyParams, resolveProject } from "../../_lib/project";

const body = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  key: projectKey,
  /** Also add this project's people and teams, with the same roles. */
  members: z.boolean().default(false),
});

/**
 * Make a new project with this one's settings, workflow, ticket types, priorities, labels
 * and custom fields (and optionally its members). Tickets, sprints, milestones and
 * integrations are not copied. You become the new project's admin.
 */
export const POST = route({ usage: "project_duplicated", auth: "member", params: keyParams, body }, async ({ db, params, body }) => {
  const from = await resolveProject(db, params.key);
  const { data, error } = await db.rpc("duplicate_project", { p_from: from.id, p: body });
  if (error) {
    if (error.code === "23505") throw conflict(`The key ${body.key} is already used by another project. Try a different one.`);
    throw error;
  }
  return NextResponse.json({ project: data }, { status: 201 });
});
