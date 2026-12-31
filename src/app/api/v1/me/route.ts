import { siteInfo } from "@/lib/server/app-url";
import { route } from "@/lib/api/route";

/**
 * What the app gets from workspace_settings, with the value to use when a column is not
 * there yet (new code running before its migration). Read with select("*"), which never
 * fails on a missing column, then copied field by field: other columns (mail settings,
 * keys) never leave the server.
 */
const WORKSPACE_DEFAULTS = {
  name: "Workloop",
  logo_path: null as string | null,
  week_start: 1,
  date_format: "MMM d, yyyy",
  require_mfa: false,
  onboarded: true,
  installed_version: null as string | null,
  skipped_version: null as string | null,
  default_sprint_days: 14,
  default_point_scale: [1, 2, 3, 5, 8, 13] as number[],
  usage_stats_enabled: false,
};

function pickDefaults<T extends Record<string, unknown>>(row: Record<string, unknown> | null, defaults: T): T {
  const out = { ...defaults };
  for (const k of Object.keys(defaults) as (keyof T)[]) {
    const v = row?.[k as string];
    if (v !== undefined) out[k] = v as T[keyof T];
  }
  return out;
}

/**
 * Who am I, plus workspace basics the app shell needs. The phone app relies on
 * user.role_name and the dates block keeping their names and places.
 */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const [{ data: profile }, { data: row, error: settingsError }, { count: unread }, { data: permissions }] = await Promise.all([
    db.from("profiles").select("user_id,email,display_name,avatar_path,time_zone,date_format,workspace_role,role_id,role:roles(name)").eq("user_id", user.id).single(),
    db.from("workspace_settings").select("*").eq("id", 1).maybeSingle(),
    db.from("notifications").select("id", { head: true, count: "exact" }).eq("user_id", user.id).is("read_at", null),
    db.rpc("my_permissions"),
  ]);
  if (settingsError) console.error("[me] workspace settings:", settingsError.message);
  // Always an object, so the app shell can render even if the settings could not be read.
  const settings = pickDefaults(row, WORKSPACE_DEFAULTS);
  const role = (profile as { role?: { name?: string } | null } | null)?.role;
  return {
    user: {
      ...profile,
      aal: user.aal,
      hasMfa: user.hasMfa,
      /** Stable for the phone app: the name of the person's workspace role (default or custom). */
      role_name: role?.name ?? null,
    },
    workspace: settings,
    unreadNotifications: unread ?? 0,
    /**
     * Stable for the phone app: how to show dates. The person's own format
     * wins over the workspace's; week_start is 0 (Sunday) to 6.
     */
    dates: {
      week_start: settings.week_start,
      date_format: profile?.date_format ?? settings.date_format,
      workspace_date_format: settings.date_format,
      time_zone: profile?.time_zone ?? null,
    },
    /** Workspace permissions from the person's role (see src/lib/shared/permissions.ts). */
    permissions: permissions ?? [],
    /** Admins only: where links point, so the app can offer to update it after a move to a new address. */
    ...(user.role === "owner" || user.role === "admin" ? { site: await siteInfo() } : {}),
  };
});
