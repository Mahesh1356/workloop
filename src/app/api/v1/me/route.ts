import { route } from "@/lib/api/route";

/** Who am I, plus workspace basics the app shell needs. */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const [{ data: profile }, { data: settings }, { count: unread }] = await Promise.all([
    db.from("profiles").select("user_id,email,display_name,avatar_path,time_zone,date_format,workspace_role").eq("user_id", user.id).single(),
    db.from("workspace_settings").select("name,logo_path,week_start,date_format,require_mfa,onboarded,installed_version,skipped_version,default_sprint_days,default_point_scale").eq("id", 1).single(),
    db.from("notifications").select("id", { head: true, count: "exact" }).eq("user_id", user.id).is("read_at", null),
  ]);
  return {
    user: { ...profile, aal: user.aal, hasMfa: user.hasMfa },
    workspace: settings,
    unreadNotifications: unread ?? 0,
  };
});
