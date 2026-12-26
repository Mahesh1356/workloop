import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "./project";

export type CopyKind = "statuses" | "types" | "priorities" | "fields";

const body = z.object({ from: z.string().trim().min(1).max(20) });

/**
 * POST /projects/:key/<kind>/copy { from }: add the other project's statuses, types,
 * priorities or custom fields that this project doesn't have yet (matched by name).
 * Nothing is changed or removed, so existing tickets are untouched.
 */
export function copyConfigRoute(kind: CopyKind) {
  return route({ params: keyParams, body }, async ({ db, params, body }) => {
    const [to, from] = await Promise.all([resolveProject(db, params.key, "member"), resolveProject(db, body.from)]);
    const copied = must(await db.rpc("copy_project_config", { p_project: to.id, p_from: from.id, p_kind: kind })) as number;
    return { ok: true, copied };
  });
}
