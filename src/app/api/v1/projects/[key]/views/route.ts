import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParam, resolveProject } from "../../../items/_lib/items";

const viewBody = z.object({
  name: z.string().trim().min(1).max(80),
  shared: z.boolean().default(false),
  view_type: z.enum(["list", "board", "timeline"]).default("list"),
  filters: z.record(z.string(), z.unknown()).default({}),
  columns: z.array(z.unknown()).max(50).default([]),
});

const COLS = "id,project_id,owner_id,name,shared,view_type,filters,columns,version,created_at,updated_at";

/** Saved views: my own plus views shared with the project (RLS decides). */
export const GET = route({ params: keyParam }, async ({ db, params }) => {
  const project = await resolveProject(db, params.key);
  const views = must(await db.from("saved_views").select(COLS).eq("project_id", project.id).order("name"));
  return { views };
});

export const POST = route({ usage: "saved_view_created", params: keyParam, body: viewBody }, async ({ db, params, body, user }) => {
  const project = await resolveProject(db, params.key);
  const json = JSON.stringify(body.filters).length + JSON.stringify(body.columns).length;
  if (json > 20_000) return Response.json({ error: { code: "payload_too_large", message: "View is too large" } }, { status: 413 });
  const view = must(
    await db
      .from("saved_views")
      .insert({ project_id: project.id, owner_id: user.id, name: body.name, shared: body.shared, view_type: body.view_type, filters: body.filters as never, columns: body.columns as never })
      .select(COLS)
      .single(),
  );
  return Response.json({ view }, { status: 201 });
});
