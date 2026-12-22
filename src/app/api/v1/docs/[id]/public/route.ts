import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { env } from "@/lib/server/env";
import { newToken } from "@/lib/server/tokens";
import { docState, idParam, one } from "../../_lib/docs";

const body = z.object({
  expires_at: z.iso.datetime({ offset: true }).nullable().optional(),
  /** Only change the expiry of the current link (keeps the token). */
  keep_token: z.boolean().optional(),
});

function baseUrl(fallback: string) {
  const u = env.appUrl;
  if (!u) return fallback;
  return (u.startsWith("http") ? u : `https://${u}`).replace(/\/$/, "");
}

/**
 * Turn on a public read-only link (space admins). The URL with its long
 * random token is returned once; only the token's hash is stored, so a new
 * link replaces the old one.
 */
export const POST = route({ params: idParam, body }, async ({ db, params, body, req }) => {
  const st = await docState(db, params.id, "admin");
  if (st.deleted) throw new ApiError("bad_request", "Restore the page from the trash first");
  const expires = body.expires_at ?? null;
  if (expires && new Date(expires).getTime() <= Date.now()) throw new ApiError("bad_request", "Pick an expiry in the future");
  if (body.keep_token) {
    const d = one(
      await db
        .from("docs")
        .update({ public_expires_at: expires })
        .eq("id", params.id)
        .not("public_token_hash", "is", null)
        .select("public_expires_at")
        .maybeSingle(),
      "This page has no public link yet",
    );
    return { url: null, expires_at: d.public_expires_at };
  }
  const { token, hash } = newToken();
  must(
    await db
      .from("docs")
      .update({ public_token_hash: hash, public_enabled_at: new Date().toISOString(), public_expires_at: expires })
      .eq("id", params.id)
      .select("id")
      .single(),
  );
  return { url: `${baseUrl(req.nextUrl.origin)}/share/${token}`, expires_at: expires };
});

/** Turn the public link off; the old URL stops working at once. */
export const DELETE = route({ params: idParam }, async ({ db, params }) => {
  await docState(db, params.id, "admin");
  must(
    await db
      .from("docs")
      .update({ public_token_hash: null, public_enabled_at: null, public_expires_at: null })
      .eq("id", params.id)
      .select("id")
      .single(),
  );
  return { ok: true };
});
