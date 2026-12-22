import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { newToken } from "@/lib/server/tokens";
import { env } from "@/lib/server/env";
import { email } from "@/lib/shared/schemas";

const INVITE_SELECT = "id,email,role,project_ids,project_role,expires_at,accepted_at,accepted_by,revoked_at,created_by,created_at,version";

const createBody = z
  .object({
    role: z.enum(["member", "admin", "guest"]).default("member"),
    email: z.union([email, z.literal("").transform(() => null)]).nullish(),
    project_ids: z.array(z.uuid()).max(50).default([]),
    project_role: z.enum(["viewer", "member"]).default("viewer"),
  })
  .refine((b) => b.role === "guest" || b.project_ids.length === 0, {
    message: "Only guest invites carry project access",
    path: ["project_ids"],
  });

function inviteLink(req: Request, token: string) {
  const base = env.appUrl ? (env.appUrl.startsWith("http") ? env.appUrl : `https://${env.appUrl}`) : new URL(req.url).origin;
  return `${base.replace(/\/$/, "")}/invite/${token}`;
}

/**
 * Create an invite link (admins). Only the token's hash is stored, so the link
 * is shown once. Links expire after 7 days and work once.
 */
export const POST = route({ auth: "admin", body: createBody, limit: "invite" }, async ({ db, body, user, req }) => {
  const projectIds = [...new Set(body.project_ids)];
  if (body.role === "guest" && projectIds.length) {
    const { count } = await db.from("projects").select("id", { head: true, count: "exact" }).in("id", projectIds).is("deleted_at", null);
    if ((count ?? 0) !== projectIds.length) throw badRequest("One of the chosen projects doesn't exist");
  }
  const { token, hash } = newToken();
  const invite = must(
    await db
      .from("invites")
      .insert({ email: body.email ?? null, role: body.role, project_ids: projectIds, project_role: body.project_role, token_hash: hash, created_by: user.id })
      .select(INVITE_SELECT)
      .single(),
  );
  return NextResponse.json({ invite, link: inviteLink(req, token) }, { status: 201 });
});

/** Invites, newest first, with a computed status (admins). */
export const GET = route({ auth: "admin" }, async ({ db }) => {
  const rows = must(await db.from("invites").select(INVITE_SELECT).order("created_at", { ascending: false }).limit(100));
  const now = Date.now();
  const invites = rows.map((r) => ({
    ...r,
    status: r.accepted_at ? "accepted" : r.revoked_at ? "revoked" : new Date(r.expires_at).getTime() < now ? "expired" : "pending",
  }));
  return { invites };
});
