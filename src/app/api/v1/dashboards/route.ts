import { route, must } from "@/lib/api/route";
import type { Db } from "@/lib/server/supabase";
import { badRequest, notFound } from "@/lib/api/errors";
import { MAX_DASHBOARDS } from "@/lib/shared/dashboard-widgets";
import { DASH_COLS, createBody, myPermissions, newDashboard, usableWidgets, type Shares } from "./_lib";

/**
 * My dashboards, dashboards shared with me (WL-20) and the one I last opened. Someone opening
 * the dashboard for the first time gets a copy of the workspace default, if an admin chose
 * one, or "My dashboard" with every widget their role can see.
 */
export const GET = route({ auth: "member", perm: "dashboard.view" }, async ({ db, user }) => {
  const [list, prefs] = await Promise.all([
    db.from("dashboards").select(DASH_COLS).order("created_at"),
    db.from("dashboard_prefs").select("current_id").maybeSingle(),
  ]);
  const all = must(list);
  let mine = all.filter((d) => d.owner_id === user.id);
  const shared = all.filter((d) => d.owner_id !== user.id);
  if (mine.length === 0) {
    const perms = await myPermissions(db);
    const def = shared.find((d) => d.is_default);
    const start = def
      ? { name: def.name, filter: def.filter, widgets: usableWidgets(def.widgets, perms) }
      : newDashboard(perms, "My dashboard");
    // Made in the database under a lock, so two tabs opening at once don't make two.
    const { error: firstError } = await db.rpc("dashboard_create_first", { p_name: start.name, p_filter: start.filter, p_widgets: start.widgets });
    if (firstError) throw firstError;
    mine = must(await db.from("dashboards").select(DASH_COLS).eq("owner_id", user.id).order("created_at"));
  }

  // Who my dashboards are shared with, and who shared the others.
  const { data: shareRows, error: sharesError } = await db
    .from("dashboard_shares")
    .select("dashboard_id,target,target_id")
    .in("dashboard_id", mine.map((d) => d.id));
  if (sharesError) throw sharesError;
  const sharesOf = (id: string): Shares => {
    const rows = (shareRows ?? []).filter((r) => r.dashboard_id === id);
    return {
      everyone: rows.some((r) => r.target === "everyone"),
      teams: rows.filter((r) => r.target === "team").map((r) => r.target_id!),
      people: rows.filter((r) => r.target === "user").map((r) => r.target_id!),
    };
  };
  const ownerIds = [...new Set(shared.map((d) => d.owner_id))];
  const { data: owners, error: ownersError } = ownerIds.length
    ? await db.from("profiles").select("user_id,display_name,avatar_path").in("user_id", ownerIds)
    : { data: [], error: null };
  if (ownersError) throw ownersError;

  if (prefs.error) throw prefs.error;
  const wanted = prefs.data?.current_id;
  const current_id = all.some((d) => d.id === wanted) || mine.some((d) => d.id === wanted) ? wanted! : mine[0].id;
  return {
    dashboards: mine.map((d) => ({ ...d, mine: true, shares: sharesOf(d.id) })),
    shared: shared.map((d) => ({ ...d, mine: false, owner: (owners ?? []).find((o) => o.user_id === d.owner_id) ?? null })),
    current_id,
  };
});

/** A new dashboard: the default widgets, or a copy of mine or of one shared with me. */
export const POST = route({ usage: "dashboard_created", auth: "member", perm: "dashboard.view", body: createBody }, async ({ db, body, user }) => {
  const { count, error } = await db.from("dashboards").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if (error) throw error;
  if ((count ?? 0) >= MAX_DASHBOARDS) throw badRequest(`You can have up to ${MAX_DASHBOARDS} dashboards`);

  const perms = await myPermissions(db);
  const start = body.copy_from ? await copyOf(db, body.copy_from, perms) : newDashboard(perms, body.name);
  const { data: dashboard, error: insertError } = await db
    .from("dashboards")
    .insert({ owner_id: user.id, name: body.name, filter: start.filter, widgets: start.widgets })
    .select(DASH_COLS)
    .single();
  if (insertError) throw insertError;
  await db.from("dashboard_prefs").upsert({ user_id: user.id, current_id: dashboard.id, updated_at: new Date().toISOString() });
  return Response.json({ dashboard: { ...dashboard, mine: true, shares: { everyone: false, teams: [], people: [] } } }, { status: 201 });
});

async function copyOf(db: Db, id: string, perms: string[]) {
  const { data, error } = await db.from("dashboards").select("filter,widgets").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("Dashboard not found");
  return { filter: data.filter, widgets: usableWidgets(data.widgets, perms) };
}
