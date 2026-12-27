import "server-only";
import { z } from "zod";
import { ApiError, badRequest, fromDbError, notFound } from "@/lib/api/errors";
import type { SessionUser } from "@/lib/api/route";
import type { Db } from "@/lib/server/supabase";
import type { Json } from "@/lib/db/types";
import { rankBetween } from "@/lib/shared/rank";
import { toPlainText } from "@/lib/shared/tiptap";
import { formFields, ticketFromResponse, ticketMap, type Answers, type FormField, type TicketMap } from "@/lib/shared/forms";
import { uuid } from "@/lib/shared/schemas";

export const formParams = z.object({ id: uuid });
export const responseParams = z.object({ id: uuid, rid: uuid });
/** Form links: /f/<slug>, 22 url-safe characters. */
export const slugParams = z.object({ slug: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/) });

export const FORM_COLS =
  "id,title,description,fields,access,access_project_id,access_project_ids,slug,accepting,thank_you,ticket_enabled,ticket_project_id," +
  "ticket_status_id,ticket_type_id,ticket_map,response_count,last_response_at,created_by,version,created_at,updated_at,deleted_at,published_at,draft";

/** What a person filling a form gets (no ticket settings, no counts). */
export const FILL_COLS = "id,title,description,fields,access,access_project_id,access_project_ids,accepting,thank_you,deleted_at,published_at";

export const RESPONSE_COLS =
  "id,form_id,number,answers,submitted_by,source,source_meta,created_at,work_item_id,ticket_created_by,ticket_created_at," +
  "ticket:work_items(id,number,title,deleted_at,project:projects(key,name))";

export type FormRow = {
  id: string;
  title: string;
  description: string;
  fields: FormField[];
  access: "workspace" | "project" | "public";
  /** The first of access_project_ids (kept for older clients). */
  access_project_id: string | null;
  /** access "project": members of any of these projects can fill the form. */
  access_project_ids: string[];
  slug: string;
  accepting: boolean;
  thank_you: string;
  ticket_enabled: boolean;
  ticket_project_id: string | null;
  ticket_status_id: string | null;
  ticket_type_id: string | null;
  ticket_map: Partial<TicketMap>;
  response_count: number;
  last_response_at: string | null;
  created_by: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** When it was first published; null while it is a draft nobody can fill yet. */
  published_at: string | null;
  /** Saved but unpublished changes to the title, description and questions. */
  draft: FormContent | null;
};

/** The part of a form that is drafted and published together. */
export type FormContent = { title: string; description: string; fields: FormField[] };

/** JSON with sorted keys, to compare questions (jsonb reorders keys). */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/** What the builder edits: the unpublished changes if there are any, else the live form. */
export function contentOf(form: Pick<FormRow, "title" | "description" | "fields" | "draft">): FormContent {
  return form.draft ?? { title: form.title, description: form.description, fields: form.fields };
}

/**
 * Keep the ticket mapping in step with the questions: a question that was removed,
 * or that changed to a kind that can't fill that ticket field, is unmapped.
 */
export function fitTicketMap(fields: FormField[], map: TicketMap): TicketMap {
  const type = (id: string | null | undefined) => (id ? fields.find((f) => f.id === id)?.type : undefined);
  const ok: Record<"title_field" | "description_field" | "priority_field" | "due_field", string[]> = {
    title_field: ["short_text", "long_text", "dropdown", "date"],
    description_field: ["short_text", "long_text"],
    priority_field: ["dropdown"],
    due_field: ["date"],
  };
  const next = { ...map };
  for (const k of Object.keys(ok) as (keyof typeof ok)[]) if (next[k] && !ok[k].includes(type(next[k]) ?? "")) next[k] = null;
  return next;
}

export const formBody = {
  title: z.string().trim().min(1, "Give the form a title").max(200),
  description: z.string().max(2000),
  fields: formFields,
  access: z.enum(["workspace", "project", "public"]),
  access_project_id: uuid.nullable(),
  access_project_ids: z.array(uuid).max(20, "Pick up to 20 projects"),
  accepting: z.boolean(),
  thank_you: z.string().max(1000),
  ticket_enabled: z.boolean(),
  ticket_project_id: uuid.nullable(),
  ticket_status_id: uuid.nullable(),
  ticket_type_id: uuid.nullable(),
  ticket_map: ticketMap,
};

export function canManage(form: Pick<FormRow, "created_by">, user: SessionUser) {
  return form.created_by === user.id || user.role === "owner" || user.role === "admin";
}

/** A form the caller manages (RLS shows forms they can fill too, so check here as well). */
export async function loadManagedForm(db: Db, id: string, user: SessionUser): Promise<FormRow> {
  const r = await db.from("forms").select(FORM_COLS).eq("id", id).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  const form = r.data as unknown as FormRow | null;
  if (!form || !canManage(form, user)) throw notFound("Form not found");
  return form;
}

/** Check that the ticket mapping only points at questions of the right kind. */
export function checkTicketMap(fields: FormField[], map: TicketMap) {
  const type = (id: string | null) => (id ? fields.find((f) => f.id === id)?.type : undefined);
  const bad = (what: string) => badRequest(what);
  if (map.title_field && !["short_text", "long_text", "dropdown", "date"].includes(type(map.title_field) ?? "")) throw bad("Pick a text question for the ticket title");
  if (map.description_field && !["short_text", "long_text"].includes(type(map.description_field) ?? "")) throw bad("Pick a text question for the description");
  if (map.priority_field && type(map.priority_field) !== "dropdown") throw bad("Pick a dropdown question for the priority");
  if (map.due_field && type(map.due_field) !== "date") throw bad("Pick a date question for the due date");
}

/**
 * Make the ticket for one response. `db` is either the signed-in person (the
 * "Create ticket" button: their ticket permissions apply) or the service client
 * (automatic tickets: the history says "Form").
 */
export async function createTicketForResponse(
  db: Db,
  form: Pick<FormRow, "title" | "fields" | "ticket_map">,
  response: { id: string; number: number; answers: Answers; submitted_by: string | null },
  target: { project_id: string; status_id?: string | null; type_id?: string | null },
): Promise<{ id: string; number: number; project_id: string }> {
  const defaults = (await db.rpc("item_create_defaults", { p_project: target.project_id })).data as {
    status_id: string | null;
    type_id: string | null;
    last_rank: string | null;
  } | null;
  const status_id = target.status_id ?? defaults?.status_id;
  const type_id = target.type_id ?? defaults?.type_id;
  if (!status_id || !type_id) throw badRequest("That project has no statuses or ticket types yet");
  const t = ticketFromResponse({ title: form.title, fields: formFields.parse(form.fields), ticket_map: form.ticket_map }, response);
  const payload = {
    project_id: target.project_id,
    status_id,
    type_id,
    title: t.title,
    description: t.description,
    description_text: toPlainText(t.description),
    priority: t.priority,
    due_date: t.due_date,
    assignee_id: t.assignee_id,
    reporter_id: response.submitted_by,
    rank: rankBetween(defaults?.last_rank ?? null, null),
  };
  const r = await db.rpc("form_ticket_create", { p_response: response.id, p: payload as unknown as Json });
  if (r.error) {
    // A gone assignee shouldn't lose the ticket: try once more without one.
    if (r.error.code === "23503" && payload.assignee_id) {
      const again = await db.rpc("form_ticket_create", { p_response: response.id, p: { ...payload, assignee_id: null } as unknown as Json });
      if (again.error) throw fromDbError(again.error);
      return again.data as unknown as { id: string; number: number; project_id: string };
    }
    throw fromDbError(r.error);
  }
  if (!r.data) throw new ApiError("internal", "The ticket wasn't created");
  return r.data as unknown as { id: string; number: number; project_id: string };
}

export type StoredResponse = { id: string; number: number; submitted_by: string | null; ticket: { id: string; number: number; project_id: string } | null };

/**
 * Save checked answers as a response and, when the form makes tickets, its ticket.
 * Runs as the server (service client): callers have already checked who may fill
 * the form, validated the answers and applied the rate limit. A failed automatic
 * ticket keeps the response; a manager can press "Create ticket" on it later.
 */
export async function storeResponse(
  svc: Db,
  form: Pick<FormRow, "id" | "title" | "fields" | "ticket_map" | "ticket_enabled" | "ticket_project_id" | "ticket_status_id" | "ticket_type_id">,
  answers: Answers,
  from: { userId: string | null; source: "web" | "slack" | "teams" | "api"; meta?: Record<string, unknown>; ipHash?: string | null },
): Promise<StoredResponse> {
  const saved = await svc.rpc("submit_form_response", {
    p_form: form.id,
    p_answers: answers as never,
    p_user: from.userId as never,
    p_source: from.source,
    p_ip_hash: (from.ipHash ?? null) as never,
    p_meta: (from.meta ?? {}) as never,
  });
  if (saved.error || !saved.data) {
    if (saved.error?.code === "WL409") throw new ApiError("conflict", "This form isn't taking responses right now.");
    if (saved.error?.code === "P0002") throw notFound("This form doesn't exist or was turned off.");
    throw new ApiError("internal", "Couldn't send your response. Please try again.");
  }
  const response = saved.data as unknown as { id: string; number: number; submitted_by: string | null };
  let ticket: StoredResponse["ticket"] = null;
  if (form.ticket_enabled && form.ticket_project_id) {
    try {
      ticket = await createTicketForResponse(svc, { title: form.title, fields: formFields.parse(form.fields), ticket_map: form.ticket_map }, { ...response, answers }, {
        project_id: form.ticket_project_id,
        status_id: form.ticket_status_id,
        type_id: form.ticket_type_id,
      });
    } catch (e) {
      console.error("[forms] automatic ticket failed", e);
    }
  }
  return { ...response, ticket };
}
