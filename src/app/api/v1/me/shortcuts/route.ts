import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";

const kind = z.enum(["project", "space", "form", "board"]);

/**
 * My starred and recently opened projects, doc spaces and forms, for the sidebar's order:
 * starred first (oldest star first), then recent (latest first), then the rest.
 */
export const GET = route({}, async ({ db, user }) => {
  const [starred, recent] = await Promise.all([
    db.from("starred_items").select("kind,target_id,created_at").eq("user_id", user.id).order("created_at"),
    db.from("recent_items").select("kind,target_id,visited_at").eq("user_id", user.id).order("visited_at", { ascending: false }),
  ]);
  if (starred.error) throw fromDbError(starred.error);
  if (recent.error) throw fromDbError(recent.error);
  return {
    starred: starred.data.map((r) => ({ kind: r.kind, id: r.target_id, at: r.created_at })),
    recent: recent.data.map((r) => ({ kind: r.kind, id: r.target_id, at: r.visited_at })),
  };
});

const body = z.object({ kind, id: z.uuid(), starred: z.boolean() }).strict();

/** Star or unstar a project, doc space or form for myself. */
export const PUT = route({ body }, async ({ db, user, body }) => {
  const q = body.starred
    ? db.from("starred_items").upsert({ user_id: user.id, kind: body.kind, target_id: body.id }, { onConflict: "user_id,kind,target_id", ignoreDuplicates: true })
    : db.from("starred_items").delete().eq("user_id", user.id).eq("kind", body.kind).eq("target_id", body.id);
  const { error } = await q;
  if (error) throw fromDbError(error);
  return { ok: true, starred: body.starred };
});
