import { route, must } from "@/lib/api/route";

/** AI apps I connected with "Sign in with Workloop" (Claude, ChatGPT…), most recent first. */
export const GET = route({}, async ({ db }) => {
  const rows = must(
    await db
      .from("oauth_grants")
      .select("id,app_name,redirect_host,scopes,created_at,last_used_at")
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
  );
  return { apps: rows };
});
