import { z } from "zod";
import { appUrl, requestOrigin } from "@/lib/server/app-url";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { newToken } from "@/lib/server/tokens";
import { email } from "@/lib/shared/schemas";
import { inviteAccess, resolveInviteAccess } from "./_lib";

const INVITE_SELECT = "id,email,role,role_id,project_ids,project_role,project_role_id,project_access,expires_at,accepted_at,accepted_by,revoked_at,created_by,created_at,version";

const createBody = inviteAccess.extend({ email: z.union([email, z.literal("").transform(() => null)]).nullish() });

async function inviteLink(req: Request, token: string) {
  const base = (await appUrl()) ?? requestOrigin(req) ?? new URL(req.url).origin;
  return `${base}/invite/${token}`;
}

/**
 * Create an invite link (admins). Only the token's hash is stored, so the link
 * is shown once. Links expire after 7 days and work once.
 */
export const POST = route({ usage: "invite_sent", auth: "admin", body: createBody, limit: "invite", perm: "people.manage" }, async ({ db, body, user, req }) => {
  const access = await resolveInviteAccess(db, body);
  const { token, hash } = newToken();
  const invite = must(
    await db
      .from("invites")
      .insert({ ...access, email: body.email ?? null, token_hash: hash, created_by: user.id })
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
