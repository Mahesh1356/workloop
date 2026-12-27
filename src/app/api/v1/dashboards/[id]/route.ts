import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { DASH_COLS, checkWidgets, myPermissions, patchBody } from "../_lib";

const params = z.object({ id: z.uuid() });

/** One of my dashboards. */
export const GET = route({ auth: "member", perm: "dashboard.view", params }, async ({ db, params }) => {
  const dashboard = must(await db.from("dashboards").select(DASH_COLS).eq("id", params.id).maybeSingle(), "Dashboard not found");
  return { dashboard };
});

/** Rename a dashboard, change its filter, or its widgets (order, size, own filters). */
export const PATCH = route({ auth: "member", perm: "dashboard.view", params, body: patchBody }, async ({ db, params, body }) => {
  const patch: { name?: string; filter?: never; widgets?: never } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.filter !== undefined) patch.filter = body.filter as never;
  if (body.widgets !== undefined) {
    checkWidgets(body.widgets, await myPermissions(db));
    patch.widgets = body.widgets as never;
  }
  const dashboard = await updateVersioned(db, "dashboards", params.id, body.version, patch, DASH_COLS);
  return { dashboard };
});

/** Delete a dashboard. Deleting the last one is fine: the next visit starts a fresh one. */
export const DELETE = route({ auth: "member", perm: "dashboard.view", params }, async ({ db, params }) => {
  const { data, error } = await db.from("dashboards").delete().eq("id", params.id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("Dashboard not found");
  return { ok: true };
});
