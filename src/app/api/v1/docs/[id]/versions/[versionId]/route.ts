import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { docState } from "../../../_lib/docs";

const params = z.object({ id: z.uuid(), versionId: z.uuid() });

/** One version with its content (for preview). */
export const GET = route({ params }, async ({ db, params }) => {
  const v = must(
    await db
      .from("doc_versions")
      .select("id,title,name,content,created_at,updated_at,restored_from,author:profiles(user_id,display_name,avatar_path)")
      .eq("id", params.versionId)
      .eq("doc_id", params.id)
      .maybeSingle(),
    "Version not found",
  );
  return { version: v };
});

/** Name or rename a version (null clears the name). */
export const PATCH = route({ params, body: z.object({ name: z.string().trim().max(120).nullable() }) }, async ({ db, params, body }) => {
  await docState(db, params.id, "edit");
  const v = must(
    await db
      .from("doc_versions")
      .update({ name: body.name || null })
      .eq("id", params.versionId)
      .eq("doc_id", params.id)
      .select("id,name")
      .maybeSingle(),
    "Version not found",
  );
  return { version: v };
});
