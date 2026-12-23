import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { version } from "@/lib/shared/schemas";

const COLS = "mcp_enabled,mcp_read_only,version";

/** AI connection settings: workspace switch, read-only mode and the team/person exceptions (admins). */
export const GET = route({ auth: "admin", perm: "ai.manage" }, async ({ db }) => {
  const [settings, rules, tokens] = await Promise.all([
    db.from("workspace_settings").select(COLS).eq("id", 1).single(),
    db.from("mcp_access").select("id,allowed,created_at,team:teams(id,name),person:profiles(user_id,display_name,email,avatar_path)").order("created_at"),
    // How many people have working tokens (counts only, no token details).
    db.rpc("mcp_token_counts"),
  ]);
  return { settings: must(settings), rules: must(rules), tokens: must(tokens) };
});

const patchBody = z.object({ version, mcp_enabled: z.boolean().optional(), mcp_read_only: z.boolean().optional() })
  .refine((b) => b.mcp_enabled !== undefined || b.mcp_read_only !== undefined, "Nothing to change");

export const PATCH = route({ auth: "admin", body: patchBody, perm: "ai.manage" }, async ({ db, body }) => {
  const { version: v, ...patch } = body;
  const { data, error } = await db.from("workspace_settings").update(patch).eq("id", 1).eq("version", v).select(COLS).maybeSingle();
  if (error) throw error;
  if (!data) {
    const current = must(await db.from("workspace_settings").select(COLS).eq("id", 1).single());
    throw new ApiError("version_conflict", "Someone else saved a newer version", { current });
  }
  return { settings: data };
});

const ruleBody = z
  .object({ team_id: z.uuid().optional(), user_id: z.uuid().optional(), allowed: z.boolean() })
  .refine((b) => !!b.team_id !== !!b.user_id, "Pick a team or a person");

/** Add or change an exception for a team or a person. */
export const PUT = route({ auth: "admin", body: ruleBody, perm: "ai.manage" }, async ({ db, body }) => {
  const match = body.team_id ? { team_id: body.team_id } : { user_id: body.user_id! };
  let q = db.from("mcp_access").select("id");
  q = body.team_id ? q.eq("team_id", body.team_id) : q.eq("user_id", body.user_id!);
  const found = await q.maybeSingle();
  if (found.error) throw found.error;
  const existing = found.data as { id: string } | null;
  const r = existing
    ? await db.from("mcp_access").update({ allowed: body.allowed }).eq("id", existing.id).select("id").single()
    : await db.from("mcp_access").insert({ ...match, allowed: body.allowed }).select("id").single();
  return NextResponse.json({ rule: must(r) }, { status: existing ? 200 : 201 });
});

/** Remove an exception: ?id=… */
export const DELETE = route({ auth: "admin", query: z.object({ id: z.uuid() }) }, async ({ db, query }) => {
  const rows = must(await db.from("mcp_access").delete().eq("id", query.id).select("id"));
  if (!rows.length) throw new ApiError("not_found", "Rule not found");
  return { ok: true };
});
