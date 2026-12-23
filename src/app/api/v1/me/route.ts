import { siteInfo } from "@/lib/server/app-url";
import { route } from "@/lib/api/route";

/** Who am I, plus workspace basics the app shell needs. */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const [{ data: profile }, { data: settings }, { count: unread }, { data: permissions }] = await Promise.all([
    db.from("profiles").select("user_id,email,display_name,avatar_path,time_zone,date_format,workspace_role,role_id,role:roles(name)").eq("user_id", user.id).single(),
    db.from("workspace_settings").select("name,logo_path,week_start,date_format,require_mfa,onboarded,installed_version,skipped_version,default_sprint_days,default_point_scale").eq("id", 1).single(),
    db.from("notifications").select("id", { head: true, count: "exact" }).eq("user_id", user.id).is("read_at", null),
    db.rpc("my_permissions"),
  ]);
  return {
    user: { ...profile, aal: user.aal, hasMfa: user.hasMfa },
    workspace: settings,
    unreadNotifications: unread ?? 0,
    /** Workspace permissions from the person's role (see src/lib/shared/permissions.ts). */
    permissions: permissions ?? [],
    /** Admins only: where links point, so the app can offer to update it after a move to a new address. */
    ...(user.role === "owner" || user.role === "admin" ? { site: await siteInfo() } : {}),
  };
});
