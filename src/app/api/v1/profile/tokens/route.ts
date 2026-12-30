import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, forbidden } from "@/lib/api/errors";
import { newPat } from "@/lib/server/mcp-auth";

const COLS = "id,name,prefix,scopes,created_at,last_used_at,expires_at,revoked_at";
const MAX_ACTIVE = 10;

/** My access tokens for the AI connection (never the token itself), and whether I may connect. */
export const GET = route({}, async ({ db }) => {
  const [tokens, access] = await Promise.all([
    db.from("personal_access_tokens").select(COLS).order("created_at", { ascending: false }).limit(50),
    db.rpc("mcp_my_access"),
  ]);
  return { tokens: must(tokens), access: must(access) };
});

const createBody = z.object({
  name: z.string().trim().min(1, "Give the token a name").max(60),
  /** Every token expires (WL-66): 30, 90 or 365 days, 90 when not chosen. No "never". */
  expires_in_days: z.union([z.literal(30), z.literal(90), z.literal(365)]).default(90),
  /** read is always included; write = create and change, delete = remove. Read-only unless asked (WL-66). */
  scopes: z.array(z.enum(["read", "write", "delete"])).max(3).default(["read"]),
});

/** Make a token. The full token is shown once in this answer; only its hash is kept. */
export const POST = route({ body: createBody }, async ({ db, body, user }) => {
  const access = must(await db.rpc("mcp_my_access")) as { allowed: boolean };
  if (!access.allowed) throw forbidden("The AI connection is turned off for you. Ask a workspace admin.");
  const { count } = await db.from("personal_access_tokens").select("id", { head: true, count: "exact" }).is("revoked_at", null);
  if ((count ?? 0) >= MAX_ACTIVE) throw new ApiError("bad_request", `You can have up to ${MAX_ACTIVE} tokens. Revoke one you no longer use.`);
  const { token, hash, prefix } = newPat();
  const expires_at = new Date(Date.now() + body.expires_in_days * 864e5).toISOString();
  const row = must(
    await db
      .from("personal_access_tokens")
      .insert({ user_id: user.id, name: body.name, token_hash: hash, prefix, expires_at, scopes: [...new Set(["read", ...body.scopes])] })
      .select(COLS)
      .single(),
  );
  return NextResponse.json({ token: row, secret: token }, { status: 201 });
});
