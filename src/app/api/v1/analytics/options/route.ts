import { route, must } from "@/lib/api/route";

/** What the filter builder can offer: projects, teams, people you may see, types, statuses, labels, sprints, milestones and custom fields. */
export const GET = route({ auth: "member", perm: "dashboard.view" }, async ({ db }) => {
  return must(await db.rpc("analytics_options"));
});
