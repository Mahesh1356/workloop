import { route } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { loadApp } from "@/lib/server/chat-apps/store";
import { teamsManifest } from "@/lib/server/chat-apps/teams";
import { TEAMS_COLOR_PNG, TEAMS_OUTLINE_PNG } from "@/lib/server/chat-apps/teams-icons";
import { zip } from "@/lib/server/zip";

/** The Teams app package (manifest.json + icons) to upload in Teams or the Teams admin center. */
export const GET = route({ perm: "settings.manage" }, async ({ req }) => {
  const app = await loadApp("teams");
  if (!app.config.app_id) throw badRequest("Save the Microsoft App ID first.");
  const origin = await publicOrigin(req);
  if (!origin.startsWith("https://")) throw badRequest("Teams needs Workloop on a public https address. Open Workloop at its https address, or set APP_URL.");
  const manifest = teamsManifest(app.config.app_id, origin, app.config.default_project ?? null);
  const file = zip([
    { name: "manifest.json", data: JSON.stringify(manifest, null, 2) },
    { name: "color.png", data: Buffer.from(TEAMS_COLOR_PNG, "base64") },
    { name: "outline.png", data: Buffer.from(TEAMS_OUTLINE_PNG, "base64") },
  ]);
  return new Response(Buffer.from(file), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="workloop-teams-app.zip"', "Cache-Control": "no-store" },
  });
});
