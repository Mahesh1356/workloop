import { route, must } from "@/lib/api/route";

/** My signed-in phones (the Workloop app), most recently used first. `current` marks the phone making this call. */
export const GET = route({}, async ({ db, appSession }) => {
  const rows = must(
    await db
      .from("app_sessions")
      .select("id,device_name,platform,app_version,created_at,last_used_at")
      .is("revoked_at", null)
      .order("last_used_at", { ascending: false })
      .limit(50),
  );
  return { devices: rows.map((r) => ({ ...r, current: r.id === appSession?.id })) };
});
