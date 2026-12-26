import { route, must } from "@/lib/api/route";
import type { Db } from "@/lib/server/supabase";
import { badRequest, notFound } from "@/lib/api/errors";
import { MAX_DASHBOARDS } from "@/lib/shared/dashboard-widgets";
import { DASH_COLS, createBody, found, myPermissions, newDashboard } from "./_lib";

/**
 * My dashboards and the one I last opened. Someone opening the dashboard for the first time
 * gets "My dashboard" with every widget their role can see.
 */
export const GET = route({ auth: "member", perm: "dashboard.view" }, async ({ db, user }) => {
  const [list, prefs] = await Promise.all([
    db.from("dashboards").select(DASH_COLS).order("created_at"),
    db.from("dashboard_prefs").select("current_id").maybeSingle(),
  ]);
  let dashboards = must(list);
  if (dashboards.length === 0) {
    const perms = await myPermissions(db);
    const start = newDashboard(perms, "My dashboard");
    const made = found(await db.from("dashboards").insert({ owner_id: user.id, ...start }).select(DASH_COLS).single());
    dashboards = [made];
  }
  if (prefs.error) throw prefs.error;
  const wanted = prefs.data?.current_id;
  const current_id = dashboards.some((d) => d.id === wanted) ? wanted! : dashboards[0].id;
  return { dashboards, current_id };
});

/** A new dashboard: the default widgets, or a copy of one of mine. */
export const POST = route({ auth: "member", perm: "dashboard.view", body: createBody }, async ({ db, body, user }) => {
  const { count, error } = await db.from("dashboards").select("id", { count: "exact", head: true });
  if (error) throw error;
  if ((count ?? 0) >= MAX_DASHBOARDS) throw badRequest(`You can have up to ${MAX_DASHBOARDS} dashboards`);

  const start = body.copy_from ? await copyOf(db, body.copy_from) : newDashboard(await myPermissions(db), body.name);
  const { data: dashboard, error: insertError } = await db
    .from("dashboards")
    .insert({ owner_id: user.id, name: body.name, filter: start.filter, widgets: start.widgets })
    .select(DASH_COLS)
    .single();
  if (insertError) throw insertError;
  await db.from("dashboard_prefs").upsert({ user_id: user.id, current_id: dashboard.id, updated_at: new Date().toISOString() });
  return Response.json({ dashboard }, { status: 201 });
});

async function copyOf(db: Db, id: string) {
  const { data, error } = await db.from("dashboards").select("filter,widgets").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("Dashboard not found");
  return { filter: data.filter, widgets: data.widgets };
}
