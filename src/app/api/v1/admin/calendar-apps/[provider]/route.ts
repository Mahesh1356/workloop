import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { forgetOrgTokens, googleDelegatedToken, parseServiceAccount } from "@/lib/server/calendar/org-access";
import { MeetingError } from "@/lib/server/calendar/providers";
import { loadApps, saveApp, splitDomains, type ServiceAccount } from "@/lib/server/calendar/store";
import { providerParams } from "../../../calendar/_lib";
import { publicApps } from "../_lib";

const body = z
  .object({
    version: z.number().int().min(0),
    enabled: z.boolean().optional(),
    client_id: z.string().trim().min(1, "Enter the client ID").max(300).optional(),
    client_secret: z.string().trim().min(1).max(500).optional(),
    /** Microsoft only; empty means any work or school account. Company-wide access needs it. */
    tenant_id: z.string().trim().max(100).regex(/^[A-Za-z0-9.-]*$/, "That doesn't look like a tenant ID").nullable().optional(),
    /** Company-wide access. Microsoft turns it on through the admin approval, so only off here. */
    org_enabled: z.boolean().optional(),
    /** Google Workspace: the service account's JSON key; empty removes it. */
    service_account: z.string().trim().max(10_000).nullable().optional(),
    /** Google Workspace: the company's email domains, comma separated. */
    org_domains: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

/** Save a provider's app (client ID and secret), turn it on or off, and set up company-wide access. */
export const PATCH = route({ perm: "settings.manage", params: providerParams, body }, async ({ req, user, params: { provider }, body: b }) => {
  const cur = (await loadApps()).find((a) => a.provider === provider)!;
  let key: ServiceAccount | null | undefined;
  if (b.service_account !== undefined) {
    if (provider !== "google") throw badRequest("Only Google uses a service account");
    try {
      key = b.service_account ? parseServiceAccount(b.service_account) : null;
    } catch (e) {
      throw badRequest(e instanceof MeetingError ? e.message : "That isn't a service account key");
    }
  }
  const domains = b.org_domains !== undefined ? splitDomains(b.org_domains) : cur.org_domains;
  if (domains.some((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))) throw badRequest("Enter email domains like company.com, separated by commas");
  const next = {
    ...cur,
    version: b.version,
    enabled: b.enabled ?? cur.enabled,
    client_id: b.client_id ?? cur.client_id,
    tenant_id: provider !== "microsoft" ? null : b.tenant_id !== undefined ? b.tenant_id || null : cur.tenant_id,
    org_domains: provider === "google" ? domains : [],
    org_enabled: b.org_enabled ?? cur.org_enabled,
  };
  const hasKey = key !== undefined ? !!key : !!cur.service_account;
  if (key === null) next.org_enabled = false;
  if (provider === "google" && next.client_id && !next.client_id.endsWith(".apps.googleusercontent.com")) throw badRequest("A Google client ID ends with .apps.googleusercontent.com");
  if (provider === "microsoft" && next.client_id && !z.guid().safeParse(next.client_id).success) throw badRequest("The Application (client) ID has 36 characters with dashes");
  if (provider === "zoom" && next.client_id && !/^[A-Za-z0-9_-]{8,100}$/.test(next.client_id)) throw badRequest("That doesn't look like a Zoom client ID");
  if (next.enabled && (!next.client_id || !(b.client_secret ?? cur.secret))) throw badRequest("Save the client ID and secret before turning this on");
  if (b.org_enabled && provider === "microsoft" && !cur.org_enabled) throw badRequest("Use Allow for the whole company, so a Microsoft admin can approve it");
  if (b.org_enabled && provider === "zoom") throw badRequest("Zoom has no calendar to read");
  if (provider === "google" && next.org_enabled && (!hasKey || !domains.length)) throw badRequest("Save the service account key and your email domains first");

  // Check a new key works: Google gives a token for someone in the company (me, when I'm in one of the domains).
  if (provider === "google" && key && domains.includes(user.email.split("@")[1]?.toLowerCase() ?? "")) {
    try {
      await googleDelegatedToken(key, user.email);
    } catch (e) {
      throw badRequest(e instanceof MeetingError ? e.message : "Google didn't accept the service account");
    }
  }
  if (cur.version !== b.version || !(await saveApp(next, b.client_secret, user.id, key))) {
    throw new ApiError("version_conflict", "Someone else saved these settings meanwhile. Reload and try again.");
  }
  forgetOrgTokens();
  return { apps: await publicApps(req) };
});
