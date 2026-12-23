import { z } from "zod";
import { route } from "@/lib/api/route";
import { got } from "../admin/_lib/save";
import { CURRENT_VERSION, deployRepo, isNewer, latestRelease, releasesRepo } from "./_lib/check";

/**
 * Is a newer Workloop release out? (admins). Checked at most twice a day.
 * If GitHub can't be reached or the repo is private (404), there is simply no update.
 */
export const GET = route({ auth: "admin", perm: "settings.manage", query: z.object({ refresh: z.enum(["1"]).optional() }) }, async ({ db, query }) => {
  const ws = got(
    await db.from("workspace_settings").select("skipped_version,latest_version,latest_checked_at,latest_notes,latest_url,latest_security").eq("id", 1).single(),
  );
  const latest = await latestRelease(db, ws, query.refresh === "1");
  const available = isNewer(latest.version);
  const deploy = deployRepo();
  return {
    current: CURRENT_VERSION,
    latest: latest.version,
    available,
    security: available && latest.security,
    notes: available ? latest.notes : null,
    url: latest.url,
    checkedAt: latest.checkedAt,
    skipped: ws.skipped_version,
    hidden: available && !latest.security && ws.skipped_version === latest.version,
    releasesRepo: releasesRepo(),
    deployRepo: deploy,
    actionsUrl: deploy ? `https://github.com/${deploy}/actions/workflows/update-workloop.yml` : null,
  };
});
