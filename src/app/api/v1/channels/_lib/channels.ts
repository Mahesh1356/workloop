import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { after } from "next/server";
import type { Db } from "@/lib/server/supabase";
import { createServiceClient } from "@/lib/server/supabase";
import { badRequest, fromDbError, notFound, forbidden } from "@/lib/api/errors";
import { resolveProject } from "@/app/api/v1/projects/_lib/project";
import { seal, unseal } from "@/lib/server/seal";
import { PROJECT_EVENTS, SPACE_EVENTS, checkUrl, type ChannelKind } from "@/lib/server/notify/format";

export const CHANNEL_SELECT =
  "id,project_id,space_id,kind,name,url_hint,events,enabled,last_status,last_delivery_at,consecutive_failures,version,created_at,updated_at";

export const kind = z.enum(["slack", "teams", "discord", "google_chat", "webhook"]);
export const eventKey = z.enum([...PROJECT_EVENTS, ...SPACE_EVENTS] as [string, ...string[]]);

export type Scope = { project_id: string | null; space_id: string | null; events: readonly string[] };

/** Finds the project or space the caller named and checks they may manage its notifications. */
export async function resolveScope(db: Db, q: { project?: string; space?: string }): Promise<Scope & { can_manage: boolean; label: string }> {
  if (!!q.project === !!q.space) throw badRequest("Give a project or a docs space");
  if (q.project) {
    const p = await resolveProject(db, q.project);
    const { data, error } = await db.rpc("my_project_permissions", { p_project: p.id });
    if (error) throw fromDbError(error);
    const perms = (data ?? []) as string[];
    return { project_id: p.id, space_id: null, events: PROJECT_EVENTS, can_manage: perms.includes("project.integrations"), label: p.key };
  }
  const { data: space, error } = await db.from("spaces").select("id,name").eq("id", q.space!).is("deleted_at", null).maybeSingle();
  if (error) throw fromDbError(error);
  if (!space) throw notFound("Docs space not found");
  const { data: role, error: e2 } = await db.rpc("my_space_role", { p_space: space.id });
  if (e2) throw fromDbError(e2);
  return { project_id: null, space_id: space.id, events: SPACE_EVENTS, can_manage: role === "admin", label: space.name };
}

export function validateUrl(k: ChannelKind, url: string): URL {
  const r = checkUrl(k, url);
  if (!r.ok) throw badRequest(r.message, { field: "url" });
  return r.url;
}

export function newSigningSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

export async function saveSecrets(channelId: string, url: string | null, signingSecret?: string | null) {
  const svc = createServiceClient();
  const row: Record<string, unknown> = {};
  if (url !== null) row.url_sealed = seal(url);
  if (signingSecret !== undefined) row.signing_secret_sealed = signingSecret ? seal(signingSecret) : null;
  // Without a new address, update in place (an insert would need url_sealed).
  const { error } =
    url === null
      ? await svc.from("notification_channel_secrets").update(row as never).eq("channel_id", channelId)
      : await svc.from("notification_channel_secrets").upsert({ channel_id: channelId, ...row } as never, { onConflict: "channel_id" });
  if (error) throw fromDbError(error);
}

export async function readSecrets(channelId: string): Promise<{ url: string; signingSecret: string | null }> {
  const svc = createServiceClient();
  const { data, error } = await svc.from("notification_channel_secrets").select("url_sealed,signing_secret_sealed").eq("channel_id", channelId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw badRequest("This channel has no address saved. Edit it and paste the address again.");
  try {
    return { url: unseal(data.url_sealed), signingSecret: data.signing_secret_sealed ? unseal(data.signing_secret_sealed) : null };
  } catch {
    throw badRequest("The saved address can't be read, probably because WORKLOOP_SECRET changed. Edit the channel and paste it again.");
  }
}

/** Loads a channel the caller can see (RLS: only people who may manage it). */
export async function loadChannel(db: Db, id: string) {
  const { data, error } = await db.from("notification_channels").select(CHANNEL_SELECT).eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("Channel not found");
  return data;
}

export function assertEvents(scope: Scope, events: string[]) {
  const wrong = events.filter((e) => !scope.events.includes(e));
  if (wrong.length) throw badRequest(`These events don't apply here: ${wrong.join(", ")}`, { field: "events" });
}

export function requireManage(can: boolean) {
  if (!can) throw forbidden("Your role doesn't allow managing notifications here");
}

/** Send queued deliveries after this response (no-op outside a request). */
export function scheduleFlush() {
  try {
    after(() => import("@/lib/server/notify/send").then((m) => m.flushNotifications()).catch((e) => console.error("[notify]", e)));
  } catch {
    /* outside a request scope */
  }
}
