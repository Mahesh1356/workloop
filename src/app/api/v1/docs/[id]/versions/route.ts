import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { docState, idParam, one } from "../../_lib/docs";

export const VERSION_SELECT = "id,title,name,created_at,updated_at,restored_from,author_id,author:profiles(user_id,display_name,avatar_path)";

/** Version history, newest first (?before=<created_at> for older ones). */
export const GET = route({ params: idParam, query: z.object({ before: z.iso.datetime({ offset: true }).optional() }) }, async ({ db, params, query }) => {
  await docState(db, params.id);
  let q = db.from("doc_versions").select(VERSION_SELECT).eq("doc_id", params.id).order("created_at", { ascending: false }).limit(50);
  if (query.before) q = q.lt("created_at", query.before);
  const versions = must(await q);
  return { versions, has_more: versions.length === 50 };
});

/** Save the page as it is now under a name, e.g. "Spec approved" (space editors). */
export const POST = route({ params: idParam, body: z.object({ name: z.string().trim().min(1, "Enter a name").max(120) }) }, async ({ db, params, body, user }) => {
  await docState(db, params.id, "edit");
  const cur = one(await db.from("docs").select("title,content").eq("id", params.id).maybeSingle(), "Page not found");
  const version = must(
    await db
      .from("doc_versions")
      .insert({ doc_id: params.id, title: cur.title, content: cur.content, author_id: user.id, name: body.name })
      .select(VERSION_SELECT)
      .single(),
  );
  return NextResponse.json({ version }, { status: 201 });
});
