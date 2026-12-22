import { route, must } from "@/lib/api/route";
import { requireSpaceRole, spaceParams } from "../../_lib/spaces";

/** Bring a trashed space back (space admins). */
export const POST = route({ params: spaceParams }, async ({ db, params }) => {
  await requireSpaceRole(db, params.id, "admin");
  const space = must(await db.from("spaces").update({ deleted_at: null }).eq("id", params.id).select("id,name,deleted_at,version").single());
  return { space };
});
