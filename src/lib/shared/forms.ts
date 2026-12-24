import { z } from "zod";
import { priorities } from "./schemas";

/**
 * Forms: field types, the rules for a form's questions and answers, and how a
 * response turns into a ticket. Shared by the API and the browser so both check
 * the same things.
 */

export const FIELD_TYPES = ["short_text", "long_text", "dropdown", "checkbox", "date", "file", "rating"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_LABEL: Record<FieldType, string> = {
  short_text: "Short text",
  long_text: "Long text",
  dropdown: "Dropdown",
  checkbox: "Checkboxes",
  date: "Date",
  file: "File upload",
  rating: "Rating",
};

export const FORM_ACCESS = ["workspace", "project", "public"] as const;
export type FormAccess = (typeof FORM_ACCESS)[number];

export const FORM_SOURCES = ["web", "slack", "teams", "api"] as const;
export type FormSource = (typeof FORM_SOURCES)[number];
export const SOURCE_LABEL: Record<FormSource, string> = { web: "Web form", slack: "Slack", teams: "Microsoft Teams", api: "API" };

/** Limits for file questions (Vercel caps a request body at 4.5 MB). */
export const FORM_FILE_MAX_BYTES = 4 * 1024 * 1024;
export const FORM_FILES_PER_FIELD = 3;
/** Name of the hidden spam-trap field on public forms. Real people never fill it. */
export const HONEYPOT = "website";

const fieldId = z.string().regex(/^[a-z0-9]{4,16}$/, "Invalid question id");

export const formField = z
  .object({
    id: fieldId,
    type: z.enum(FIELD_TYPES),
    label: z.string().trim().min(1, "Every question needs a title").max(300),
    help: z.string().trim().max(500).default(""),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    /** Rating scale (3 to 10 stars). */
    max: z.number().int().min(3).max(10).default(5),
  })
  .superRefine((f, ctx) => {
    if ((f.type === "dropdown" || f.type === "checkbox") && f.options.length === 0) {
      ctx.addIssue({ code: "custom", message: `"${f.label}" needs at least one choice`, path: ["options"] });
    }
    if (new Set(f.options.map((o) => o.toLowerCase())).size !== f.options.length) {
      ctx.addIssue({ code: "custom", message: `"${f.label}" has the same choice twice`, path: ["options"] });
    }
  });
export type FormField = z.output<typeof formField>;

export const formFields = z
  .array(formField)
  .max(50, "A form can have up to 50 questions")
  .refine((a) => new Set(a.map((f) => f.id)).size === a.length, "Two questions have the same id");

export const ticketMap = z.object({
  /** Question whose answer becomes the ticket title (otherwise "<form title> #<number>"). */
  title_field: fieldId.nullable().default(null),
  /** Question whose answer opens the ticket description. */
  description_field: fieldId.nullable().default(null),
  /** Dropdown question whose answer, when it names a priority, sets the priority. */
  priority_field: fieldId.nullable().default(null),
  /** Date question whose answer becomes the due date. */
  due_field: fieldId.nullable().default(null),
  priority: z.enum(priorities).default("none"),
  assignee_id: z.uuid().nullable().default(null),
  /** Add every answer to the description (on by default). */
  include_all: z.boolean().default(true),
});
export type TicketMap = z.output<typeof ticketMap>;

export type FileAnswer = { name: string; size: number; mime: string; path: string };
export type AnswerValue = string | number | string[] | FileAnswer[] | null;
export type Answers = Record<string, AnswerValue>;

export function newFieldId(): string {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-4);
}

export function emptyField(type: FieldType): FormField {
  return {
    id: newFieldId(),
    type,
    label: "",
    help: "",
    required: false,
    options: type === "dropdown" || type === "checkbox" ? ["Option 1"] : [],
    max: 5,
  };
}

/**
 * Check one response against the form's questions. Returns the clean answers
 * (unknown keys dropped, text trimmed) or a map of question id → message.
 * File answers are checked separately, where the files are uploaded.
 */
export function checkAnswers(
  fields: FormField[],
  raw: Record<string, unknown>,
): { ok: true; answers: Answers } | { ok: false; errors: Record<string, string> } {
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const v = raw[f.id];
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    if (f.type === "file") {
      // Filled in by the server after upload; only "required" is checked here.
      if (f.required && empty) errors[f.id] = "Add a file";
      if (!empty) answers[f.id] = v as FileAnswer[];
      continue;
    }
    if (empty) {
      if (f.required) errors[f.id] = f.type === "checkbox" ? "Pick at least one" : f.type === "dropdown" || f.type === "rating" ? "Pick one" : "This question is required";
      continue;
    }
    switch (f.type) {
      case "short_text":
      case "long_text": {
        if (typeof v !== "string") { errors[f.id] = "Enter text"; break; }
        const t = v.trim();
        const max = f.type === "short_text" ? 300 : 10_000;
        if (t.length > max) errors[f.id] = `Keep it under ${max.toLocaleString()} characters`;
        else if (!t && f.required) errors[f.id] = "This question is required";
        else if (t) answers[f.id] = t;
        break;
      }
      case "dropdown":
        if (typeof v !== "string" || !f.options.includes(v)) errors[f.id] = "Pick one of the choices";
        else answers[f.id] = v;
        break;
      case "checkbox": {
        const list = Array.isArray(v) ? v : [v];
        if (!list.every((x) => typeof x === "string" && f.options.includes(x))) errors[f.id] = "Pick from the choices";
        else answers[f.id] = f.options.filter((o) => list.includes(o));
        break;
      }
      case "date":
        if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) errors[f.id] = "Use a date like 2026-12-31";
        else answers[f.id] = v;
        break;
      case "rating": {
        const n = typeof v === "number" ? v : Number(v);
        if (!Number.isInteger(n) || n < 1 || n > f.max) errors[f.id] = `Pick 1 to ${f.max}`;
        else answers[f.id] = n;
        break;
      }
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, answers };
}

/** An answer as plain text (tables, ticket descriptions). */
export function answerText(f: Pick<FormField, "type" | "max"> | undefined, v: AnswerValue | undefined): string {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) {
    if (v.length && typeof v[0] === "object") return (v as FileAnswer[]).map((x) => x.name).join(", ");
    return (v as string[]).join(", ");
  }
  if (f?.type === "rating" && typeof v === "number") return `${v} / ${f.max}`;
  return String(v);
}

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string; marks?: { type: string }[] };
const text = (t: string, bold = false): Node => ({ type: "text", text: t, ...(bold ? { marks: [{ type: "bold" }] } : {}) });
const para = (...c: Node[]): Node => ({ type: "paragraph", ...(c.length ? { content: c } : {}) });

/** Long answers keep their line breaks as separate paragraphs. */
function paragraphs(t: string): Node[] {
  return t.split(/\n{2,}|\r?\n/).map((line) => (line.trim() ? para(text(line)) : para()));
}

export type TicketFields = {
  title: string;
  description: { type: "doc"; content: Node[] };
  priority: (typeof priorities)[number];
  due_date: string | null;
  assignee_id: string | null;
};

/** Build a ticket's title, description, priority and due date from one response. */
export function ticketFromResponse(
  form: { title: string; fields: FormField[]; ticket_map: Partial<TicketMap> | null | undefined },
  response: { number: number; answers: Answers },
): TicketFields {
  const map = ticketMap.parse(form.ticket_map ?? {});
  const byId = new Map(form.fields.map((f) => [f.id, f]));
  const val = (id: string | null) => (id ? response.answers[id] : undefined);

  const titleRaw = map.title_field ? answerText(byId.get(map.title_field), val(map.title_field)) : "";
  const title = (titleRaw.replace(/\s+/g, " ").trim() || `${form.title} #${response.number}`).slice(0, 500);

  const content: Node[] = [];
  const lead = map.description_field ? answerText(byId.get(map.description_field), val(map.description_field)) : "";
  if (lead) content.push(...paragraphs(lead));
  if (map.include_all) {
    const rows = form.fields
      .filter((f) => f.id !== map.description_field)
      .map((f) => ({ f, t: answerText(f, response.answers[f.id]) }))
      .filter((r) => r.t);
    if (rows.length) {
      content.push({ type: "heading", attrs: { level: 3 }, content: [text("Form answers")] });
      content.push({
        type: "bulletList",
        content: rows.map(({ f, t }) => ({ type: "listItem", content: [para(text(`${f.label}: `, true), text(t.slice(0, 5000)))] })),
      });
    }
  }
  if (!content.length) content.push(para(text(`Response #${response.number} to ${form.title}.`)));

  let priority = map.priority;
  const pv = val(map.priority_field);
  if (typeof pv === "string") {
    const hit = priorities.find((p) => p === pv.trim().toLowerCase());
    if (hit) priority = hit;
  }
  const dv = val(map.due_field);
  const due_date = typeof dv === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dv) ? dv : null;

  return { title, description: { type: "doc", content }, priority, due_date, assignee_id: map.assignee_id };
}
