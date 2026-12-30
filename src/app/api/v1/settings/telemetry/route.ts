import { z } from "zod";
import { route } from "@/lib/api/route";
import { payloadForDay, telemetryState } from "@/lib/server/telemetry";
import { randomUUID } from "node:crypto";

/** Privacy & telemetry status + exact payload preview (admins). WL-55. */
export const GET = route({ auth: "admin" }, async ({ service }) => {
  const db = service();
  const state = await telemetryState(db);
  const today = new Date().toISOString().slice(0, 10);
  const preview = await payloadForDay(db, today, state.installationId ?? randomUUID());
  return { ...state, preview };
});

const body = z.object({ enabled: z.boolean() });

/** Turn anonymous usage statistics on or off (admins). Off by default. */
export const PATCH = route({ auth: "admin", body }, async ({ service, body }) => {
  const db = service();
  const state = await telemetryState(db);
  const patch: Record<string, unknown> = { telemetry_enabled: body.enabled };
  if (body.enabled && !state.installationId) patch.telemetry_install_id = randomUUID();
  if (body.enabled) {
    patch.telemetry_attempts = 0;
    patch.telemetry_next_attempt_at = null;
  }
  await db.from("workspace_settings").update(patch as never).eq("id", 1);
  const next = await telemetryState(db);
  const today = new Date().toISOString().slice(0, 10);
  const preview = await payloadForDay(db, today, next.installationId ?? randomUUID());
  return { ...next, preview };
});
