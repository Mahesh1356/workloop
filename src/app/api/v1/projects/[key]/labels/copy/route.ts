import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "../../../_lib/project";

const body = z.object({ from: z.string().trim().min(1).max(20) });

/** Copy another project's labels into this one (names this project already has are skipped). */
export const POST = route({ params: keyParams, body }, async ({ db, params, body }) => {
  const [to, from] = await Promise.all([resolveProject(db, params.key, "member"), resolveProject(db, body.from)]);
  const copied = must(await db.rpc("copy_project_labels", { p_project: to.id, p_from: from.id })) as number;
  return { ok: true, copied };
});
