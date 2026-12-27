import { route, must } from "@/lib/api/route";

/**
 * Whose numbers the caller may see on the dashboard (WL-17): "me", "some" (teams or
 * projects they lead) or "everyone", and those people for the Person filter.
 */
export const GET = route({ auth: "member", perm: "dashboard.view" }, async ({ db }) => {
  return must(await db.rpc("dashboard_people"));
});
