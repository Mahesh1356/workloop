import { route } from "@/lib/api/route";
import { PROVIDERS, publicView } from "./_lib";

/** Slack, Microsoft Teams and Intercom app settings (workspace admins with "Manage workspace settings"). */
export const GET = route({ perm: "settings.manage" }, async ({ req }) => {
  const apps = await Promise.all(PROVIDERS.map((p) => publicView(req, p)));
  return { apps };
});
