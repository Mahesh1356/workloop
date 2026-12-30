import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { ticketMap } from "@/lib/shared/forms";
import { FORM_COLS, checkTicketMap, contentOf, fitTicketMap, formBody, formParams, loadManagedForm, stable, type FormRow } from "../_lib/forms";

/** One form with its questions, sharing and ticket settings (form managers). */
export const GET = route({ params: formParams }, async ({ db, params, user }) => {
  const form = await loadManagedForm(db, params.id, user);
  return { form };
});

const patchBody = z
  .object({
    version,
    title: formBody.title.optional(),
    description: formBody.description.optional(),
    fields: formBody.fields.optional(),
    access: formBody.access.optional(),
    access_project_id: formBody.access_project_id.optional(),
    access_project_ids: formBody.access_project_ids.optional(),
    accepting: formBody.accepting.optional(),
    thank_you: formBody.thank_you.optional(),
    ticket_enabled: formBody.ticket_enabled.optional(),
    ticket_project_id: formBody.ticket_project_id.optional(),
    ticket_status_id: formBody.ticket_status_id.optional(),
    ticket_type_id: formBody.ticket_type_id.optional(),
    ticket_map: ticketMap.optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 1, "Nothing to change");

/**
 * Save questions or settings, with the usual version check. Before a form is first
 * published, the title, description and questions change the form itself. After
 * that they are kept as unpublished changes (`draft`) until POST /forms/:id/publish,
 * so people filling the form keep seeing the published version. Settings always
 * apply straight away.
 */
export const PATCH = route({ params: formParams, body: patchBody }, async ({ db, params, body, user }) => {
  const cur = await loadManagedForm(db, params.id, user);
  const { version: v, title, description, fields, ...settings } = body;
  const patch: Record<string, unknown> = { ...settings };
  const content = { ...(title !== undefined && { title }), ...(description !== undefined && { description }), ...(fields !== undefined && { fields }) };
  const drafting = cur.published_at !== null && Object.keys(content).length > 0;
  if (drafting) {
    const next = { ...contentOf(cur), ...content };
    // Back to exactly what is live: there's nothing left to publish.
    patch.draft = stable(next) === stable({ title: cur.title, description: cur.description, fields: cur.fields }) ? null : next;
  } else Object.assign(patch, content);
  const next = { ...cur, ...patch } as FormRow;
  // Projects: the list wins; an older client may send just one project.
  const projectIds =
    settings.access_project_ids ?? (settings.access_project_id !== undefined ? (settings.access_project_id ? [settings.access_project_id] : []) : (cur.access_project_ids ?? []));
  if (next.access === "project" && projectIds.length === 0) throw badRequest("Pick the projects whose members can fill this form");
  if (next.ticket_enabled && !next.ticket_project_id) throw badRequest("Pick the project where tickets go");
  // A new project clears the status and type unless they were sent too.
  if (patch.ticket_project_id !== undefined && patch.ticket_project_id !== cur.ticket_project_id) {
    if (patch.ticket_status_id === undefined) patch.ticket_status_id = null;
    if (patch.ticket_type_id === undefined) patch.ticket_type_id = null;
  }
  // Question edits clear mappings that no longer fit when they change the live fields.
  const ids = new Set(next.fields.map((f) => f.id));
  const savedMap = ticketMap.parse(next.ticket_map ?? {});
  const map = fields && !drafting && settings.ticket_map === undefined ? fitTicketMap(next.fields, savedMap) : savedMap;
  for (const k of ["title_field", "description_field", "priority_field", "due_field"] as const) if (map[k] && !ids.has(map[k]!)) map[k] = null;
  if (patch.fields || patch.ticket_map) patch.ticket_map = map;
  checkTicketMap(next.fields, map);
  const form = await updateVersioned(db, "forms", params.id, v, patch as never, FORM_COLS);
  return { form };
});

/** Move a form to the trash; its link stops working. Restore with POST { restore: true }. */
export const DELETE = route({ params: formParams }, async ({ db, params, user }) => {
  await loadManagedForm(db, params.id, user);
  const rows = must(await db.from("forms").update({ deleted_at: new Date().toISOString() }).eq("id", params.id).is("deleted_at", null).select("id"));
  if (!rows.length) throw new ApiError("conflict", "This form is already in the trash");
  return { ok: true };
});

/** Restore a trashed form. */
export const POST = route({ params: formParams, body: z.object({ restore: z.literal(true) }) }, async ({ db, params, user }) => {
  await loadManagedForm(db, params.id, user);
  const form = must(await db.from("forms").update({ deleted_at: null }).eq("id", params.id).select(FORM_COLS).single());
  return { form };
});
