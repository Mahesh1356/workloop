import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { requireSpaceRole, spaceParams } from "../../_lib/spaces";

/** Archive (hide from the sidebar, keep readable) or unarchive a space (space admins). */
export const POST = route({ params: spaceParams, body: z.object({ archived: z.boolean() }) }, async ({ db, params, body }) => {
  await requireSpaceRole(db, params.id, "admin");
  const space = must(
    await db
      .from("spaces")
      .update({ archived_at: body.archived ? new Date().toISOString() : null })
      .eq("id", params.id)
      .select("id,name,archived_at,version")
      .single(),
  );
  return { space };
});
