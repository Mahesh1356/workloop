import { z } from "zod";
import { route } from "@/lib/api/route";
import { connect, detectRepo, disconnect, linkState, setAutoUpdate } from "@/lib/server/github-update";
import { guard, tokenFormUrl } from "../_lib/one-click";

/** One-click updates: is GitHub connected, to which repository, and the last update run (admins). */
export const GET = route({ auth: "admin", perm: "settings.manage" }, async () => {
  const link = await guard(() => linkState(true));
  return { ...link, detectedRepo: detectRepo(), tokenUrl: tokenFormUrl(link.repo) };
});

const put = z.object({
  token: z.string().trim().min(20, "Paste the whole token").max(300).regex(/^[A-Za-z0-9_]+$/, "That doesn't look like a GitHub token"),
  repo: z.string().trim().max(140).nullable().optional(),
});

/** Connect GitHub: the token is checked against the repository and kept encrypted; it's never shown again. */
export const PUT = route({ auth: "admin", perm: "settings.manage", body: put }, async ({ body, user }) => {
  const link = await guard(() => connect(body.token, body.repo ?? null, user.id));
  return { ...link, detectedRepo: detectRepo(), tokenUrl: tokenFormUrl(link.repo) };
});

/** Turn automatic updates on or off. */
export const PATCH = route({ auth: "admin", perm: "settings.manage", body: z.object({ auto_update: z.boolean() }) }, async ({ body }) => {
  await guard(() => setAutoUpdate(body.auto_update));
  return linkState(false);
});

/** Forget the token. Updates go back to the manual steps. */
export const DELETE = route({ auth: "admin", perm: "settings.manage" }, async () => {
  await disconnect();
  return linkState(false);
});
