import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { loadApps, saveApp } from "@/lib/server/calendar/store";
import { providerParams } from "../../../calendar/_lib";
import { publicApps } from "../_lib";

const body = z
  .object({
    version: z.number().int().min(0),
    enabled: z.boolean().optional(),
    client_id: z.string().trim().min(1, "Enter the client ID").max(300).optional(),
    client_secret: z.string().trim().min(1).max(500).optional(),
    /** Microsoft only; empty means any work or school account. */
    tenant_id: z.string().trim().max(100).regex(/^[A-Za-z0-9.-]*$/, "That doesn't look like a tenant ID").nullable().optional(),
  })
  .strict();

/** Save a provider's client ID and secret, or turn it on or off. */
export const PATCH = route({ perm: "settings.manage", params: providerParams, body }, async ({ req, user, params: { provider }, body: b }) => {
  const cur = (await loadApps()).find((a) => a.provider === provider)!;
  const next = {
    ...cur,
    version: b.version,
    enabled: b.enabled ?? cur.enabled,
    client_id: b.client_id ?? cur.client_id,
    tenant_id: provider === "google" ? null : b.tenant_id !== undefined ? b.tenant_id || null : cur.tenant_id,
  };
  if (provider === "google" && next.client_id && !next.client_id.endsWith(".apps.googleusercontent.com")) throw badRequest("A Google client ID ends with .apps.googleusercontent.com");
  if (provider === "microsoft" && next.client_id && !z.guid().safeParse(next.client_id).success) throw badRequest("The Application (client) ID has 36 characters with dashes");
  if (next.enabled && (!next.client_id || !(b.client_secret ?? cur.secret))) throw badRequest("Save the client ID and secret before turning this on");
  if (cur.version !== b.version || !(await saveApp(next, b.client_secret, user.id))) {
    throw new ApiError("version_conflict", "Someone else saved these settings meanwhile. Reload and try again.");
  }
  return { apps: await publicApps(req) };
});
