import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { keyParams, loadProject } from "../../../sprints/_lib/planning";

/**
 * "Blocks" links between tickets of one project, for the Timeline's dependency arrows.
 * Row-level security limits it to tickets the caller can see.
 */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const project = await loadProject(db, params.key);
  const r = await db
    .from("work_item_links")
    .select("id,from_id,to_id,kind,src:work_items!work_item_links_from_id_fkey!inner(project_id,deleted_at),dst:work_items!work_item_links_to_id_fkey!inner(project_id,deleted_at)")
    .eq("kind", "blocks")
    .eq("src.project_id", project.id)
    .eq("dst.project_id", project.id)
    .is("src.deleted_at", null)
    .is("dst.deleted_at", null)
    .limit(5000);
  if (r.error) throw fromDbError(r.error);
  return { links: (r.data ?? []).map((l) => ({ id: l.id, from_id: l.from_id, to_id: l.to_id, kind: l.kind })) };
});
