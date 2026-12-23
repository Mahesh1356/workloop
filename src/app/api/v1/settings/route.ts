import { z } from "zod";
import { clearSiteUrlCache, siteInfo, toSiteOrigin } from "@/lib/server/app-url";
import { route, must, clearMfaCache } from "@/lib/api/route";
import { ApiError, forbidden } from "@/lib/api/errors";
import { version } from "@/lib/shared/schemas";
import { SETTINGS_SELECT, saveSettings } from "../admin/_lib/save";

/** Full workspace settings (admins). Everyone else gets the basics from /me. */
export const GET = route({ auth: "admin" }, async ({ db }) => {
  const settings = must(await db.from("workspace_settings").select(SETTINGS_SELECT).eq("id", 1).single());
  return { settings, site: await siteInfo() };
});

const DATE_FORMATS = ["MMM d, yyyy", "d MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"] as const;

const body = z.object({
  version,
  name: z.string().trim().min(1, "Enter a name").max(80).optional(),
  week_start: z.number().int().min(0).max(6).optional(),
  date_format: z.enum(DATE_FORMATS).optional(),
  default_sprint_days: z.number().int().min(1).max(60).optional(),
  default_point_scale: z
    .array(z.number().int().min(0).max(1000))
    .min(2)
    .max(20)
    .refine((a) => new Set(a).size === a.length, "No repeats")
    .optional(),
  record_history: z.boolean().optional(),
  require_mfa: z.boolean().optional(),
  onboarded: z.boolean().optional(),
  /** The address links point to when APP_URL isn't set and the app isn't on Vercel. Origin only. */
  site_url: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (v == null || v === "") return v === "" ? null : v;
      const o = toSiteOrigin(v);
      if (!o) {
        ctx.addIssue({ code: "custom", message: "Enter an address like https://work.example.com" });
        return z.NEVER;
      }
      return o;
    }),
});

/**
 * Update workspace settings (admins). The two-step rule is owner-only and
 * needs a recent two-step check (aal2); the database guard checks it too.
 * Turning history on or off is always written to the activity log.
 */
export const PATCH = route({ auth: "admin", body }, async ({ db, body, user }) => {
  const { version: v, ...patch } = body;
  if (patch.require_mfa !== undefined) {
    if (user.role !== "owner") throw forbidden("Only the workspace owner can change the two-step rule");
    if (user.aal !== "aal2") {
      throw new ApiError("forbidden", user.hasMfa ? "Confirm with your two-step code first" : "Set up two-step sign-in for yourself first", { needsMfa: true, enrolled: user.hasMfa });
    }
  }
  if (patch.default_point_scale) patch.default_point_scale = [...patch.default_point_scale].sort((a, b) => a - b);
  const settings = await saveSettings(db, v, patch);
  if (patch.require_mfa !== undefined) clearMfaCache();
  if (patch.site_url !== undefined) clearSiteUrlCache();
  return { settings, site: await siteInfo() };
});
