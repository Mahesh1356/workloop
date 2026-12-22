import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";

/** Add people to a team (admins). People already in it are skipped. */
export const POST = route(
  { auth: "admin", params: z.object({ id: z.uuid() }), body: z.object({ user_ids: z.array(z.uuid()).min(1).max(200) }) },
  async ({ db, params, body }) => {
    must(await db.from("teams").select("id").eq("id", params.id).is("deleted_at", null).maybeSingle(), "Team not found");
    const ids = [...new Set(body.user_ids)];
    const { count } = await db.from("profiles").select("user_id", { head: true, count: "exact" }).in("user_id", ids).neq("workspace_role", "guest");
    if ((count ?? 0) !== ids.length) throw badRequest("Teams can only include workspace members (not guests)");
    const { error } = await db.from("team_members").upsert(ids.map((user_id) => ({ team_id: params.id, user_id })), { onConflict: "team_id,user_id", ignoreDuplicates: true });
    if (error) throw error;
    return { ok: true, added: ids.length };
  },
);
