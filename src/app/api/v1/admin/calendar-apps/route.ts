import { route } from "@/lib/api/route";
import { publicApps } from "./_lib";

/** The workspace's Google and Microsoft apps for meetings (people who manage workspace settings). */
export const GET = route({ perm: "settings.manage" }, async ({ req }) => ({ apps: await publicApps(req) }));
