import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { got } from "../../admin/_lib/save";
import { cancelUpdate, linkState, startUpdate } from "@/lib/server/github-update";
import { CURRENT_VERSION, isNewer, latestRelease, releasesRepo } from "../_lib/check";
import { guard } from "../_lib/one-click";

/** The last update run, live from GitHub, plus the version this server runs (it changes once the new deploy is live). */
export const GET = route({ auth: "admin", perm: "settings.manage" }, async () => {
  const link = await guard(() => linkState(true));
  return { run: link.run, current: CURRENT_VERSION };
});

/** Install the newest release now: starts "Update Workloop" in the admin's own repository. */
export const POST = route(
  { usage: "update_installed", auth: "admin", perm: "settings.manage", body: z.object({ version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/) }) },
  async ({ db, body, user }) => {
    const ws = got(
      await db.from("workspace_settings").select("skipped_version,latest_version,latest_checked_at,latest_notes,latest_url,latest_security").eq("id", 1).single(),
    );
    const latest = await latestRelease(db, ws, false);
    // Only the newest published release, never an arbitrary tag.
    if (latest.version !== body.version || !isNewer(latest.version)) {
      throw new ApiError("bad_request", `Workloop ${body.version} isn't the newest release. Check for updates and try again.`);
    }
    const run = await guard(() => startUpdate(body.version, releasesRepo(), user.id));
    return { run, current: CURRENT_VERSION };
  },
);

/** Cancel the update while GitHub is still merging it. Once it has merged, Vercel is deploying it and it can't be stopped. */
export const DELETE = route({ auth: "admin", perm: "settings.manage" }, async () => {
  await guard(() => cancelUpdate());
  return { cancelled: true };
});
