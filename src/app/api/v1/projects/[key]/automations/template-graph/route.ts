import { z } from "zod";
import { route } from "@/lib/api/route";
import { templateGraph } from "@/lib/server/automations/store";
import { keyParams, resolveProject } from "../../../_lib/project";

/** A template built for this project, to load into a flow that already exists. Nothing is saved (labels the template needs are created). */
export const POST = route({ params: keyParams, body: z.object({ template: z.string().min(1).max(80) }) }, async ({ db, params, body }) => {
  const p = await resolveProject(db, params.key);
  const t = await templateGraph(db, p.id, body.template);
  return { name: t.name, description: t.description, graph: t.graph };
});
