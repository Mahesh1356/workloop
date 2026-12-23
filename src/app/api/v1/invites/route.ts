import { z } from "zod";
import { appUrl, requestOrigin } from "@/lib/server/app-url";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { newToken } from "@/lib/server/tokens";
import { env } from "@/lib/server/env";
import { email } from "@/lib/shared/schemas";

const INVITE_SELECT = "id,email,role,role_id,project_ids,project_role,project_role_id,expires_at,accepted_at,accepted_by,revoked_at,created_by,created_at,version";

const createBody = z
  .object({
    role: z.enum(["member", "admin", "guest"]).default("member"),
    email: z.union([email, z.literal("").transform(() => null)]).nullish(),
    project_ids: z.array(z.uuid()).max(50).default([]),
    project_role: z.enum(["viewer", "member"]).default("viewer"),
    /** A workspace role (default or custom); its access level wins over `role`. */
    role_id: z.uuid().optional(),
    /** For guests: the project role they get on the chosen projects. */
    project_role_id: z.uuid().optional(),
  })
  .refine((b) => b.role === "guest" || !!b.role_id || b.project_ids.length === 0, {
    message: "Only guest invites carry project access",
    path: ["project_ids"],
  });

async function inviteLink(req: Request, token: string) {
  const base = (await appUrl()) ?? requestOrigin(req) ?? new URL(req.url).origin;
  return `${base}/invite/${token}`;
}

/**
 * Create an invite link (admins). Only the token's hash is stored, so the link
 * is shown once. Links expire after 7 days and work once.
 */
export const POST = route({ auth: "admin", body: createBody, limit: "invite", perm: "people.manage" }, async ({ db, body, user, req }) => {
  const projectIds = [...new Set(body.project_ids)];
  if (body.role_id) {
    const { data: r } = await db.from("roles").select("scope,base").eq("id", body.role_id).maybeSingle();
    if (!r || r.scope !== "workspace" || r.base === "owner") throw badRequest("Pick a workspace role");
    body.role = r.base as typeof body.role;
    if (body.role !== "guest" && projectIds.length) throw badRequest("Only guest invites carry project access");
  }
  if (body.role === "guest" && projectIds.length) {
    const { count } = await db.from("projects").select("id", { head: true, count: "exact" }).in("id", projectIds).is("deleted_at", null);
    if ((count ?? 0) !== projectIds.length) throw badRequest("One of the chosen projects doesn't exist");
  }
  const { token, hash } = newToken();
  const invite = must(
    await db
      .from("invites")
      .insert({ email: body.email ?? null, role: body.role, role_id: body.role_id ?? null, project_ids: projectIds, project_role: body.project_role, project_role_id: body.project_role_id ?? null, token_hash: hash, created_by: user.id })
      .select(INVITE_SELECT)
      .single(),
  );
  return NextResponse.json({ invite, link: await inviteLink(req, token) }, { status: 201 });
});

/** Invites, newest first, with a computed status (admins). */
export const GET = route({ auth: "admin", perm: "people.manage" }, async ({ db }) => {
  const rows = must(await db.from("invites").select(INVITE_SELECT).order("created_at", { ascending: false }).limit(100));
  const now = Date.now();
  const invites = rows.map((r) => ({
    ...r,
    status: r.accepted_at ? "accepted" : r.revoked_at ? "revoked" : new Date(r.expires_at).getTime() < now ? "expired" : "pending",
  }));
  return { invites };
});
