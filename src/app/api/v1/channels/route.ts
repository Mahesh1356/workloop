import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { EVENTS, urlHint } from "@/lib/server/notify/format";
import { CHANNEL_SELECT, assertEvents, eventKey, kind, newSigningSecret, requireManage, resolveScope, saveSecrets, validateUrl } from "./_lib/channels";

const query = z.object({ project: z.string().trim().max(6).optional(), space: z.uuid().optional() });

/** Notification channels of a project (?project=KEY) or a docs space (?space=ID). URLs are never returned. */
export const GET = route({ query }, async ({ db, query: q }) => {
  const scope = await resolveScope(db, q);
  let channels: unknown[] = [];
  if (scope.can_manage) {
    const sel = db.from("notification_channels").select(CHANNEL_SELECT).order("created_at");
    const r = scope.project_id ? await sel.eq("project_id", scope.project_id) : await sel.eq("space_id", scope.space_id!);
    channels = must(r) ?? [];
  }
  return { can_manage: scope.can_manage, events: EVENTS.filter((e) => scope.events.includes(e.key)), channels };
});

const body = z.object({
  project: z.string().trim().max(6).optional(),
  space: z.uuid().optional(),
  kind,
  name: z.string().trim().min(1, "Give it a name").max(80),
  url: z.string().trim().min(8, "Paste the webhook address").max(2000),
  events: z.array(eventKey).max(20).default([]),
});

/** Add a channel. For the generic webhook, the response carries the signing secret: the only time it is shown. */
export const POST = route({ body }, async ({ db, user, body: b }) => {
  const scope = await resolveScope(db, { project: b.project, space: b.space });
  requireManage(scope.can_manage);
  const events = [...new Set(b.events)];
  assertEvents(scope, events);
  const url = validateUrl(b.kind, b.url);
  const { data: channel, error } = await db
    .from("notification_channels")
    .insert({ project_id: scope.project_id, space_id: scope.space_id, kind: b.kind, name: b.name, url_hint: urlHint(url), events, created_by: user.id })
    .select(CHANNEL_SELECT)
    .single();
  if (error) throw fromDbError(error);
  const signingSecret = b.kind === "webhook" ? newSigningSecret() : null;
  try {
    await saveSecrets(channel.id, url.toString(), signingSecret);
  } catch (e) {
    await db.from("notification_channels").delete().eq("id", channel.id);
    throw e;
  }
  return Response.json({ channel, signing_secret: signingSecret }, { status: 201 });
});
