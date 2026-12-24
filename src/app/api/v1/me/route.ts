import { siteInfo } from "@/lib/server/app-url";
import { route } from "@/lib/api/route";

/**
 * Who am I, plus workspace basics the app shell needs. The phone app relies on
 * user.role_name and the dates block keeping their names and places.
 */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const [{ data: profile }, { data: settings }, { count: unread }, { data: permissions }] = await Promise.all([
    db.from("profiles").select("user_id,email,display_name,avatar_path,time_zone,date_format,workspace_role,role_id,role:roles(name)").eq("user_id", user.id).single(),
    db.from("workspace_settings").select("name,logo_path,week_start,date_format,require_mfa,onboarded,installed_version,skipped_version,default_sprint_days,default_point_scale").eq("id", 1).single(),
    db.from("notifications").select("id", { head: true, count: "exact" }).eq("user_id", user.id).is("read_at", null),
    db.rpc("my_permissions"),
  ]);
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
      week_start: settings?.week_start ?? null,
      date_format: profile?.date_format ?? settings?.date_format ?? null,
      workspace_date_format: settings?.date_format ?? null,
      time_zone: profile?.time_zone ?? null,
    },
    /** Workspace permissions from the person's role (see src/lib/shared/permissions.ts). */
    permissions: permissions ?? [],
    /** Admins only: where links point, so the app can offer to update it after a move to a new address. */
    ...(user.role === "owner" || user.role === "admin" ? { site: await siteInfo() } : {}),
  };
});
