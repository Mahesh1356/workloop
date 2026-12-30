import { route } from "@/lib/api/route";
import { env } from "@/lib/server/env";
import { signDocToken } from "@/lib/server/tokens";
import { docState, idParam } from "../../_lib/docs";

/**
 * A 5-minute pass for live editing on this one page (space editors only).
 * The publishable key is public by design; the doc token can't read any
 * table (every RLS policy refuses wl_kind tokens) and only joins doc:<id>.
 */
export const POST = route({ usage: "doc_live_session", params: idParam }, async ({ db, params, user }) => {
  const st = await docState(db, params.id, "edit");
  if (st.deleted) return { token: null, reason: "This page is in the trash" };
  if (!env.supabaseJwtSecret || !env.supabaseUrl || !env.supabaseKey) {
    return { token: null, reason: "Live editing is not set up on this server (SUPABASE_JWT_SECRET is missing)" };
  }
  const { token, expiresAt } = await signDocToken(user.id, params.id);
  return { token, expiresAt, supabaseUrl: env.supabaseUrl, publishableKey: env.supabaseKey };
});
