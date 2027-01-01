import "server-only";
import { NextRequest } from "next/server";
import { z, type ZodType } from "zod";
import { attachMcpAuth, refusal, scopeFor, type McpAuth, type McpScope } from "./mcp-auth";
import { API_ROUTES } from "./api-registry";
import { API_GROUPS, firstSentence, groupOf } from "./mcp-tree";
import { restoreState, fromB64, toB64 } from "@/app/api/v1/docs/_lib/yjs";
import * as docsRoute from "@/app/api/v1/docs/route";
import * as docSaveRoute from "@/app/api/v1/docs/[id]/save/route";
import { textToTiptap, tiptapToText } from "@/lib/shared/tiptap-text";
import { PLAIN_TEXT_NOTE } from "@/lib/shared/tiptap-guide";
import * as meRoute from "@/app/api/v1/me/route";
import * as searchRoute from "@/app/api/v1/search/route";
import * as wqlRoute from "@/app/api/v1/wql/route";
import * as projectsRoute from "@/app/api/v1/projects/route";
import * as itemsRoute from "@/app/api/v1/projects/[key]/items/route";
import * as itemRoute from "@/app/api/v1/projects/[key]/items/[number]/route";
import * as metaRoute from "@/app/api/v1/projects/[key]/items/meta/route";
import * as sprintsRoute from "@/app/api/v1/projects/[key]/sprints/route";
import * as itemPatchRoute from "@/app/api/v1/items/[id]/route";
import * as commentsRoute from "@/app/api/v1/items/[id]/comments/route";
import * as myWorkRoute from "@/app/api/v1/my-work/route";
import * as peopleRoute from "@/app/api/v1/people/route";
import * as spacesRoute from "@/app/api/v1/spaces/route";
import * as spaceRoute from "@/app/api/v1/spaces/[id]/route";
import * as docRoute from "@/app/api/v1/docs/[id]/route";
import * as fileRoute from "@/app/api/v1/files/[id]/route";
import * as uploadRoute from "@/app/api/v1/uploads/route";
import * as uploadBytesRoute from "@/app/api/v1/uploads/[id]/route";
import * as completeUploadRoute from "@/app/api/v1/uploads/[id]/complete/route";
import { cancelPendingUpload } from "@/app/api/v1/uploads/_lib/files";
import { mcpImagesSchema, parseMcpImages } from "./mcp-images";
import * as flowsRoute from "@/app/api/v1/projects/[key]/automations/route";
import * as flowRoute from "@/app/api/v1/automations/[id]/route";
import * as flowDryRunRoute from "@/app/api/v1/automations/[id]/dry-run/route";
import * as flowRunsRoute from "@/app/api/v1/automations/[id]/runs/route";
import * as flowRunRoute from "@/app/api/v1/automations/runs/[runId]/route";
import * as flowTemplatesRoute from "@/app/api/v1/automations/templates/route";
import * as fromTemplateRoute from "@/app/api/v1/projects/[key]/automations/from-template/route";
import * as wqlGroupRoute from "@/app/api/v1/wql/group/route";
import * as dashboardsRoute from "@/app/api/v1/dashboards/route";
import * as dashboardRoute from "@/app/api/v1/dashboards/[id]/route";
import { ACTIONS, CONDITION_FIELDS, CONDITION_OPS, SMART_VALUES, TRIGGERS, graphSchema } from "@/lib/shared/automations/graph";
import { CHART_TEMPLATES, TABLE_COLUMN_VALUES, WQL_CHART_VALUES, WQL_GROUP_VALUES, WQL_MEASURE_VALUES } from "@/lib/shared/wql/group";
import { DASHBOARD_KINDS, WIDGETS, WIDGET_SIZES, newWidgetId, sizeForCols, withLayout, type DashboardWidget, type WidgetLayout } from "@/lib/shared/dashboard-widgets";

/** A grid place the AI gave, kept inside the 12 columns, or null. */
function layoutArg(v: unknown): WidgetLayout | null {
  if (!v || typeof v !== "object") return null;
  const l = v as Record<string, unknown>;
  const n = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : d);
  const w = Math.min(12, Math.max(2, n(l.w, 6)));
  // height in pixels; an older h in rows of 36px still works. Neither: the card fits its content.
  const px = typeof l.height === "number" ? n(l.height, 0) : typeof l.h === "number" ? n(l.h, 0) * 52 - 16 : 0;
  const height = px ? Math.min(2400, Math.max(48, px)) : undefined;
  return { x: Math.min(12 - w, Math.max(0, n(l.x, 0))), y: Math.max(0, n(l.y, 0)), w, ...(height ? { height } : {}) };
}


// The app's own API shapes, as much of each response as the tools read.
type Named = { id: string; name: string };
type Meta = { statuses: (Named & { category?: string })[]; types: (Named & { hidden?: boolean })[]; labels: Named[]; sprints: Named[]; milestones: Named[] };
type Person = { user_id: string; email: string; display_name: string };
type ItemRow = {
  id: string; key: string; title: string; type_id: string; status_id: string; priority: string;
  assignee_id: string | null; story_points?: number | null; due_date?: string | null; sprint_id?: string | null;
  is_blocked?: boolean; updated_at: string; version: number; label_ids?: string[]; milestone_id?: string | null;
  reporter_id?: string | null; start_date?: string | null; created_at?: string; description?: unknown;
};
type ItemDetail = {
  item: ItemRow;
  parent: { key: string; title: string } | null;
  subtasks: { key: string; title: string; status_category: string }[];
  links: { kind: string; item: { key?: string; project_key: string; number: number; title: string } }[];
  docs: { id: string; title: string }[];
  comments: { author?: { display_name: string } | null; created_at: string; body: unknown }[];
  attachments?: { id: string; mime: string; file_name: string; size: number }[];
};
/** Every tool's arguments in one bag; each tool reads only its own (see its inputSchema). */
type ToolArgs = {
  query?: string | Record<string, unknown>; wql?: string; limit?: number; project?: string; status?: string;
  assignee?: string; text?: string; include_done?: boolean; key?: string; doc_id?: string; space_id?: string;
  title?: string; description?: string; type?: string; priority?: string; due_date?: string | null;
  story_points?: number | null; parent?: string; parent_id?: string; images?: unknown; search?: string;
  path?: string; method?: string; body?: unknown; group?: string;
  flow_id?: string; run_id?: string; name?: string; graph?: unknown; enabled?: boolean; confirm?: boolean; ticket?: string;
  template?: string; by?: string; measure?: string; chart?: string; dashboard_id?: string; widget_id?: string;
  kind?: string; size?: string; widget_order?: string[]; remove?: boolean;
  split?: string; wql2?: string; label?: string; label2?: string; columns?: string[]; layout?: unknown;
};

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export class ToolError extends Error {}

/**
 * Calls the app's own API route in the same process, as the token's person.
 * Every permission check, rate limit and history entry is exactly the app's.
 */
class Api {
  constructor(private auth: McpAuth, private origin: string) {}
  async raw(handler: unknown, method: string, path: string, params: Record<string, string> = {}, body?: unknown): Promise<Response> {
    const binary = body instanceof ArrayBuffer;
    const req = new NextRequest(new URL(path, this.origin), {
      method,
      headers: body !== undefined ? { "content-type": binary ? "application/octet-stream" : "application/json" } : {},
      body: binary ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
    attachMcpAuth(req, this.auth);
    return (handler as Handler)(req, { params: Promise.resolve(params) });
  }
  async call<T = unknown>(handler: unknown, method: string, path: string, params: Record<string, string> = {}, body?: unknown): Promise<T> {
    const res = await this.raw(handler, method, path, params, body);
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    if (!res.ok) throw new ToolError(json?.error?.message ?? `Request failed (${res.status})`);
    return json as T;
  }
}

class Ctx {
  api: Api;
  private metas = new Map<string, Promise<Meta>>();
  private peopleP: Promise<Person[]> | null = null;
  constructor(public auth: McpAuth, origin: string) {
    this.api = new Api(auth, origin);
  }
  meta(key: string) {
    if (!this.metas.has(key)) this.metas.set(key, this.api.call<Meta>(metaRoute.GET, "GET", `/api/v1/projects/${key}/items/meta`, { key }));
    return this.metas.get(key)!;
  }
  people() {
    this.peopleP ??= this.api.call<{ people: Person[] }>(peopleRoute.GET, "GET", "/api/v1/people").then((r) => r.people);
    return this.peopleP;
  }
  async personName(id: string | null | undefined) {
    if (!id) return null;
    return (await this.people()).find((p) => p.user_id === id)?.display_name ?? null;
  }
  async personId(who: string): Promise<string | null> {
    const w = who.trim().toLowerCase();
    if (w === "none" || w === "nobody" || w === "unassigned") return null;
    if (w === "me") return this.auth.user.id;
    const people = await this.people();
    const exact = people.filter((p) => p.email.toLowerCase() === w || p.display_name.toLowerCase() === w);
    const hits = exact.length ? exact : people.filter((p) => p.display_name.toLowerCase().includes(w));
    if (hits.length === 1) return hits[0].user_id;
    if (!hits.length) throw new ToolError(`No one in the workspace matches "${who}". Use their email or full name.`);
    throw new ToolError(`"${who}" matches ${hits.length} people (${hits.slice(0, 5).map((p) => p.display_name).join(", ")}). Use their email.`);
  }
}

const KEY_RE = /^([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,9})$/;
function splitKey(key: string) {
  const m = KEY_RE.exec(key.trim());
  if (!m) throw new ToolError(`"${key}" is not a ticket key. Use the form WL-12.`);
  return { project: m[1]!.toUpperCase(), number: m[2]! };
}

function byName<T extends { name: string }>(list: T[], name: string, what: string): T {
  const n = name.trim().toLowerCase();
  const hit = list.find((x) => x.name.toLowerCase() === n) ?? (list.filter((x) => x.name.toLowerCase().includes(n)).length === 1 ? list.find((x) => x.name.toLowerCase().includes(n)) : undefined);
  if (!hit) throw new ToolError(`No ${what} called "${name}". Options: ${list.map((x) => x.name).join(", ")}.`);
  return hit;
}

async function summarize(ctx: Ctx, row: ItemRow, meta: Meta) {
  return {
    key: row.key,
    title: row.title,
    type: meta.types.find((t) => t.id === row.type_id)?.name ?? null,
    status: meta.statuses.find((s) => s.id === row.status_id)?.name ?? null,
    priority: row.priority,
    assignee: await ctx.personName(row.assignee_id),
    story_points: row.story_points ?? null,
    due_date: row.due_date ?? null,
    sprint: meta.sprints.find((s) => s.id === row.sprint_id)?.name ?? null,
    blocked: row.is_blocked || undefined,
    updated_at: row.updated_at,
  };
}

type Tool = {
  name: string;
  title: string;
  description: string;
  /** Permission the token needs to see and use this tool. */
  scope: McpScope;
  destructive?: boolean;
  inputSchema: Record<string, unknown>;
  run: (ctx: Ctx, args: ToolArgs) => Promise<unknown>;
};

const str = (description: string) => ({ type: "string", description });
const imageInput = {
  ...mcpImagesSchema,
  description: "Optional inline image attachments. Send file_name, mime_type, standard base64 bytes, and optional alt_text. Up to four images and 2 MB combined. Use only images supplied by the user.",
};

function validatedImages(value: unknown) {
  try {
    return parseMcpImages(value);
  } catch (error) {
    throw new ToolError(error instanceof Error ? error.message : "Invalid image attachments");
  }
}

type AttachedImage = { file_name: string; id: string; url: string; alt: string | null };
type FailedImage = { file_name: string; error: string };

async function attachImages(ctx: Ctx, target: { docId: string } | { workItemId: string }, images: ReturnType<typeof parseMcpImages>) {
  const attached: AttachedImage[] = [];
  const failed: FailedImage[] = [];
  for (const image of images) {
    let id: string | undefined;
    try {
      const start = await ctx.api.call<{ id: string }>(uploadRoute.POST, "POST", "/api/v1/uploads", {}, {
        ...target, kind: "image", fileName: image.fileName, mime: image.mime, size: image.bytes.length,
      });
      id = start.id;
      const path = `/api/v1/uploads/${id}`;
      await ctx.api.call(uploadBytesRoute.PUT, "PUT", path, { id }, Uint8Array.from(image.bytes).buffer);
      const { file } = await ctx.api.call<{ file: { id: string; url: string } }>(
        completeUploadRoute.POST, "POST", `${path}/complete`, { id },
      );
      attached.push({ file_name: image.fileName, id: file.id, url: file.url, alt: image.alt });
    } catch (error) {
      if (id) await cancelPendingUpload(ctx.auth.db, ctx.auth.user.id, id).catch(() => {});
      failed.push({ file_name: image.fileName, error: error instanceof ToolError ? error.message : "Couldn’t upload this image" });
    }
  }
  return { attached, failed };
}

function withInlineImages(text: string, images: AttachedImage[]) {
  const content = textToTiptap(text);
  content.content.push(...images.map((image) => ({
    type: "image",
    attrs: { src: image.url, fileId: image.id, alt: image.alt },
  })));
  return content;
}

export const TOOLS: Tool[] = [
  {
    name: "whoami",
    title: "Who am I",
    description: "The Workloop person this connection acts as, their role, and whether the connection is read-only.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const me = await ctx.api.call<{ workspace?: { name?: string } }>(meRoute.GET, "GET", "/api/v1/me");
      return { name: ctx.auth.user.displayName, email: ctx.auth.user.email, role: ctx.auth.user.role, workspace: me.workspace?.name, read_only: ctx.auth.readOnly };
    },
  },
  {
    name: "search",
    title: "Search",
    description: "Find tickets, docs and projects by words or a ticket key.",
    scope: "read",
    inputSchema: { type: "object", properties: { query: str("Words or a key like WL-12"), limit: { type: "integer", minimum: 1, maximum: 50 } }, required: ["query"] },
    run: async (ctx, a) => (await ctx.api.call<{ results: unknown }>(searchRoute.GET, "GET", `/api/v1/search?q=${encodeURIComponent(String(a.query ?? ""))}&limit=${a.limit ?? 20}`)).results,
  },
  {
    name: "query",
    title: "Query with WQL",
    description:
      "Find tickets across every project with WQL (Workloop Query Language, like Jira's JQL). Examples: " +
      '`assignee = me() AND statusCategory != Done ORDER BY priority DESC`, `project = WL AND created >= -7d`, ' +
      '`labels in (bug) AND sprint in openSprints()`, `text ~ "login" OR comment ~ "login"`, `"Customer" = Acme` (a custom field). ' +
      "Start with `kind = doc AND …` or `kind = form AND …` to find docs or forms. A mistake comes back with where it is and what to fix.",
    scope: "read",
    inputSchema: { type: "object", properties: { wql: str("The WQL query"), limit: { type: "integer", minimum: 1, maximum: 100 } }, required: ["wql"] },
    run: async (ctx, a) => {
      const r = await ctx.api.call<{ kind?: string; total?: number; statuses: Named[]; items: (ItemRow & { space?: { name: string }; published_at?: string | null; response_count?: number })[] }>(wqlRoute.GET, "GET", `/api/v1/wql?q=${encodeURIComponent(a.wql ?? "")}&limit=${a.limit ?? 30}`);
      if (r.kind === "doc") return { kind: "doc", total: r.total, docs: r.items.map((d) => ({ id: d.id, title: d.title, space: d.space?.name, updated_at: d.updated_at })) };
      if (r.kind === "form") return { kind: "form", total: r.total, forms: r.items.map((f) => ({ id: f.id, title: f.title, live: !!f.published_at, responses: f.response_count })) };
      const status = new Map(r.statuses.map((x) => [x.id, x.name]));
      return {
        kind: "ticket",
        total: r.total,
        tickets: await Promise.all(
          r.items.map(async (i) => ({
            key: i.key, title: i.title, status: status.get(i.status_id), priority: i.priority, assignee: await ctx.personName(i.assignee_id),
            due_date: i.due_date ?? undefined, updated_at: i.updated_at,
          })),
        ),
      };
    },
  },
  {
    name: "list_projects",
    title: "List projects",
    description: "Projects this person can see, with their keys.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) =>
      (await ctx.api.call<{ projects: { key: string; name: string; method: string; my_role: string | null; archived_at: string | null }[] }>(projectsRoute.GET, "GET", "/api/v1/projects")).projects.map((p) => ({ key: p.key, name: p.name, method: p.method, my_role: p.my_role, archived: !!p.archived_at || undefined })),
  },
  {
    name: "list_tickets",
    title: "List tickets",
    description: "Tickets in one project, newest change first. Filter by status, assignee or words. Done tickets are left out unless include_done is true.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        project: str("Project key, e.g. WL"),
        status: str("Status name, or a group: todo, in_progress, done"),
        assignee: str('"me", "none", an email or a full name'),
        text: str("Words to look for in titles and descriptions"),
        wql: str('A WQL filter on top, e.g. `priority >= High AND labels in (bug) ORDER BY due ASC` (see the query tool)'),
        include_done: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["project"],
    },
    run: async (ctx, a) => {
      const key = String(a.project).toUpperCase();
      const meta = await ctx.meta(key);
      const qs = new URLSearchParams({ sort: "updated", dir: "desc", limit: String(a.limit ?? 30), include_done: a.include_done ? "1" : "0" });
      if (a.status) {
        const cat = ["todo", "in_progress", "done"].includes(String(a.status).toLowerCase()) ? String(a.status).toLowerCase() : null;
        qs.set("status", cat ?? byName(meta.statuses, a.status, "status").id);
        if (cat === "done" || meta.statuses.find((s) => s.id === qs.get("status"))?.category === "done") qs.set("include_done", "1");
      }
      if (a.assignee) qs.set("assignee", (await ctx.personId(a.assignee)) ?? "none");
      if (a.text) qs.set("q", a.text);
      if (a.wql) {
        qs.set("wql", a.wql);
        // The query decides about done tickets and the order.
        if (!a.include_done && /statusCategory|status\s|resolved/i.test(a.wql)) qs.set("include_done", "1");
      }
      const r = await ctx.api.call<{ total?: number; items: ItemRow[] }>(itemsRoute.GET, "GET", `/api/v1/projects/${key}/items?${qs}`, { key });
      return { total: r.total ?? r.items.length, tickets: await Promise.all(r.items.map((i) => summarize(ctx, i, meta))) };
    },
  },
  {
    name: "get_ticket",
    title: "Get a ticket",
    description: "One ticket in full: fields, description, sub-tasks, links, comments, linked docs and attachments. Image attachments come with a private link that works for one hour.",
    scope: "read",
    inputSchema: { type: "object", properties: { key: str("Ticket key, e.g. WL-12") }, required: ["key"] },
    run: async (ctx, a) => {
      const { project, number } = splitKey(a.key ?? "");
      const meta = await ctx.meta(project);
      const d = await ctx.api.call<ItemDetail>(itemRoute.GET, "GET", `/api/v1/projects/${project}/items/${number}`, { key: project, number });
      const attachments = await Promise.all(
        (d.attachments ?? []).map(async (f) => {
          let link: string | null = null;
          if (String(f.mime).startsWith("image/")) {
            const res = await ctx.api.raw(fileRoute.GET, "GET", `/api/v1/files/${f.id}`, { id: f.id });
            link = res.headers.get("location");
          }
          return { name: f.file_name, type: f.mime, size: f.size, link_valid_1h: link ?? undefined };
        }),
      );
      return {
        ...(await summarize(ctx, d.item, meta)),
        labels: meta.labels.filter((l) => d.item.label_ids?.includes(l.id)).map((l) => l.name),
        milestone: meta.milestones.find((m) => m.id === d.item.milestone_id)?.name ?? null,
        reporter: await ctx.personName(d.item.reporter_id),
        start_date: d.item.start_date ?? null,
        created_at: d.item.created_at,
        description: tiptapToText(d.item.description),
        parent: d.parent ? { key: d.parent.key, title: d.parent.title } : null,
        subtasks: d.subtasks.map((s) => ({ key: s.key, title: s.title, done: s.status_category === "done" })),
        links: d.links.map((l) => ({ kind: l.kind, key: l.item.key ?? `${l.item.project_key}-${l.item.number}`, title: l.item.title })),
        docs: d.docs.map((x) => ({ id: x.id, title: x.title })),
        attachments,
        comments: d.comments.slice(-50).map((c) => ({ author: c.author?.display_name ?? null, at: c.created_at, text: tiptapToText(c.body) })),
      };
    },
  },
  {
    name: "my_work",
    title: "My open work",
    description: "Open tickets assigned to this person across all projects, soonest due first.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const r = await ctx.api.call<{ items?: { key: string; title: string; project_name: string; priority: string; due_date: string | null; status_category: string }[] }>(myWorkRoute.GET, "GET", "/api/v1/my-work");
      return (r.items ?? []).map((i) => ({ key: i.key, title: i.title, project: i.project_name, priority: i.priority, due_date: i.due_date, status_group: i.status_category }));
    },
  },
  {
    name: "list_sprints",
    title: "List sprints",
    description: "Sprints of a Scrum project with dates, goal and progress.",
    scope: "read",
    inputSchema: { type: "object", properties: { project: str("Project key") }, required: ["project"] },
    run: async (ctx, a) => {
      const key = String(a.project).toUpperCase();
      const r = await ctx.api.call<{ sprints?: { name: string; state: string; goal?: string | null; start_at?: string | null; end_at?: string | null; count: number; done_count: number; points_total: number; points_done: number }[] }>(sprintsRoute.GET, "GET", `/api/v1/projects/${key}/sprints`, { key });
      return (r.sprints ?? []).map((s) => ({ name: s.name, state: s.state, goal: s.goal ?? null, start: s.start_at?.slice(0, 10) ?? null, end: s.end_at?.slice(0, 10) ?? null, tickets: s.count, tickets_done: s.done_count, points: s.points_total, points_done: s.points_done }));
    },
  },
  {
    name: "list_doc_spaces",
    title: "List docs spaces",
    description: "Docs spaces this person can see.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => (await ctx.api.call<{ spaces: { id: string; name: string; description?: string | null }[] }>(spacesRoute.GET, "GET", "/api/v1/spaces")).spaces.map((s) => ({ id: s.id, name: s.name, description: s.description ?? null })),
  },
  {
    name: "list_docs",
    title: "List pages in a space",
    description: "Pages in one docs space, with their parent page.",
    scope: "read",
    inputSchema: { type: "object", properties: { space_id: str("Space id from list_doc_spaces") }, required: ["space_id"] },
    run: async (ctx, a) => {
      const r = await ctx.api.call<{ space?: { name: string }; docs?: { id: string; title: string; parent_id: string | null; updated_at: string }[] }>(spaceRoute.GET, "GET", `/api/v1/spaces/${a.space_id}`, { id: a.space_id ?? "" });
      return { space: r.space?.name, pages: (r.docs ?? []).map((d) => ({ id: d.id, title: d.title || "Untitled", parent_id: d.parent_id, updated_at: d.updated_at })) };
    },
  },
  {
    name: "get_doc",
    title: "Read a page",
    description: "One docs page as Markdown-like text.",
    scope: "read",
    inputSchema: { type: "object", properties: { doc_id: str("Page id") }, required: ["doc_id"] },
    run: async (ctx, a) => {
      const r = await ctx.api.call<{ doc: { id: string; title: string; updated_at: string; content: unknown }; space?: { name: string } }>(docRoute.GET, "GET", `/api/v1/docs/${a.doc_id}`, { id: a.doc_id ?? "" });
      return { id: r.doc.id, title: r.doc.title, space: r.space?.name, updated_at: r.doc.updated_at, text: tiptapToText(r.doc.content) };
    },
  },
  {
    name: "create_ticket",
    title: "Create a ticket",
    description: `Create a ticket in a project. The description can be plain text or simple Markdown. ${PLAIN_TEXT_NOTE} For a formatted description, create the ticket, then set description to Tiptap JSON with api_request PATCH /items/{id}.`,
    scope: "write",
    inputSchema: {
      type: "object",
      properties: {
        project: str("Project key"),
        title: str("Short title"),
        description: str("Plain text or simple Markdown"),
        images: imageInput,
        type: str("Ticket type name, e.g. Task or Bug"),
        status: str("Status name"),
        priority: { type: "string", enum: ["none", "low", "medium", "high", "urgent"] },
        assignee: str('"me", an email or a full name'),
        due_date: str("YYYY-MM-DD"),
        story_points: { type: "number" },
        parent: str("Parent ticket key, for a sub-task"),
      },
      required: ["project", "title"],
    },
    run: async (ctx, a) => {
      const images = validatedImages(a.images);
      const key = String(a.project).toUpperCase();
      const meta = await ctx.meta(key);
      const body: Record<string, unknown> = { title: a.title };
      if (a.description) body.description = textToTiptap(a.description);
      if (a.type) body.type_id = byName(meta.types.filter((t) => !t.hidden), a.type, "ticket type").id;
      if (a.status) body.status_id = byName(meta.statuses, a.status, "status").id;
      if (a.priority) body.priority = a.priority;
      if (a.assignee) body.assignee_id = await ctx.personId(a.assignee);
      if (a.due_date) body.due_date = a.due_date;
      if (a.story_points !== undefined) body.story_points = a.story_points;
      if (a.parent) {
        const p = splitKey(a.parent);
        const pd = await ctx.api.call<ItemDetail>(itemRoute.GET, "GET", `/api/v1/projects/${p.project}/items/${p.number}`, { key: p.project, number: p.number });
        body.parent_id = pd.item.id;
      }
      const r = await ctx.api.call<{ item: ItemRow }>(itemsRoute.POST, "POST", `/api/v1/projects/${key}/items`, { key }, body);
      const created = await summarize(ctx, r.item, meta);
      if (!images.length) return { created };

      const results = await attachImages(ctx, { workItemId: r.item.id }, images);
      let inlineError: string | undefined;
      if (results.attached.length) {
        try {
          await ctx.api.call(itemPatchRoute.PATCH, "PATCH", `/api/v1/items/${r.item.id}`, { id: r.item.id }, {
            version: r.item.version,
            description: withInlineImages(a.description ?? "", results.attached),
          });
        } catch (error) {
          inlineError = error instanceof ToolError ? error.message : "Couldn’t insert the attachments into the description";
        }
      }
      return { created, images: { ...results, inline_error: inlineError } };
    },
  },
  {
    name: "update_ticket",
    title: "Update a ticket",
    description: `Change a ticket's title, description, status, priority, assignee, due date or points. Only the fields you give change. ${PLAIN_TEXT_NOTE} For a formatted description, use api_request PATCH /items/{id} with description as Tiptap JSON.`,
    scope: "write",
    inputSchema: {
      type: "object",
      properties: {
        key: str("Ticket key, e.g. WL-12"),
        title: str("New title"),
        description: str("New description (replaces the old one)"),
        status: str("Status name"),
        priority: { type: "string", enum: ["none", "low", "medium", "high", "urgent"] },
        assignee: str('"me", "none", an email or a full name'),
        due_date: { type: ["string", "null"], description: "YYYY-MM-DD, or null to clear" },
        story_points: { type: ["number", "null"] },
      },
      required: ["key"],
    },
    run: async (ctx, a) => {
      const { project, number } = splitKey(a.key ?? "");
      const meta = await ctx.meta(project);
      const d = await ctx.api.call<ItemDetail>(itemRoute.GET, "GET", `/api/v1/projects/${project}/items/${number}`, { key: project, number });
      const body: Record<string, unknown> = { version: d.item.version };
      if (a.title) body.title = a.title;
      if (a.description !== undefined) body.description = a.description ? textToTiptap(a.description) : null;
      if (a.status) body.status_id = byName(meta.statuses, a.status, "status").id;
      if (a.priority) body.priority = a.priority;
      if (a.assignee !== undefined) body.assignee_id = await ctx.personId(a.assignee);
      if (a.due_date !== undefined) body.due_date = a.due_date;
      if (a.story_points !== undefined) body.story_points = a.story_points;
      if (Object.keys(body).length === 1) throw new ToolError("Give at least one field to change.");
      const r = await ctx.api.call<{ item: ItemRow }>(itemPatchRoute.PATCH, "PATCH", `/api/v1/items/${d.item.id}`, { id: d.item.id }, body);
      return { updated: await summarize(ctx, { ...r.item, key: d.item.key }, meta) };
    },
  },
  {
    name: "add_comment",
    title: "Comment on a ticket",
    description: `Add a comment to a ticket as this person. ${PLAIN_TEXT_NOTE} For a formatted comment, use api_request POST /items/{id}/comments with body as Tiptap JSON.`,
    scope: "write",
    inputSchema: { type: "object", properties: { key: str("Ticket key"), text: str("The comment") }, required: ["key", "text"] },
    run: async (ctx, a) => {
      const { project, number } = splitKey(a.key ?? "");
      const d = await ctx.api.call<ItemDetail>(itemRoute.GET, "GET", `/api/v1/projects/${project}/items/${number}`, { key: project, number });
      await ctx.api.call(commentsRoute.POST, "POST", `/api/v1/items/${d.item.id}/comments`, { id: d.item.id }, { body: textToTiptap(a.text ?? "") });
      return { ok: true, ticket: d.item.key };
    },
  },
  {
    name: "delete_ticket",
    title: "Move a ticket to the trash",
    description: "Move a ticket to the trash. Admins can restore it for 30 days; after that it is deleted for good.",
    scope: "delete",
    inputSchema: { type: "object", properties: { key: str("Ticket key, e.g. WL-12") }, required: ["key"] },
    run: async (ctx, a) => {
      const { project, number } = splitKey(a.key ?? "");
      const d = await ctx.api.call<ItemDetail>(itemRoute.GET, "GET", `/api/v1/projects/${project}/items/${number}`, { key: project, number });
      await ctx.api.call(itemPatchRoute.DELETE, "DELETE", `/api/v1/items/${d.item.id}`, { id: d.item.id });
      return { trashed: d.item.key };
    },
  },
  {
    name: "create_doc",
    title: "Create a docs page",
    description: `Create a page in a docs space, optionally under a parent page, with text in plain text or simple Markdown. ${PLAIN_TEXT_NOTE} For formatting, create the page, then save Tiptap JSON with api_request POST /docs/{id}/content (its inputs list the blocks and marks).`,
    scope: "write",
    inputSchema: {
      type: "object",
      properties: { space_id: str("Space id from list_doc_spaces"), title: str("Page title"), text: str("Page content (plain text or simple Markdown)"), parent_id: str("Parent page id, to nest it"), images: imageInput },
      required: ["space_id", "title"],
    },
    run: async (ctx, a) => {
      const images = validatedImages(a.images);
      const r = await ctx.api.call<{ doc: { id: string; title: string } }>(docsRoute.POST, "POST", "/api/v1/docs", {}, { space_id: a.space_id, title: a.title, parent_id: a.parent_id ?? null });
      const created = { id: r.doc.id, title: r.doc.title };
      if (!images.length) {
        if (a.text) await writeDoc(ctx, r.doc.id, a.text, a.title);
        return { created };
      }
      const results = await attachImages(ctx, { docId: r.doc.id }, images);
      let contentError: string | undefined;
      if (a.text || results.attached.length) {
        try {
          await writeDoc(ctx, r.doc.id, a.text ?? "", a.title, results.attached);
        } catch (error) {
          contentError = error instanceof ToolError ? error.message : "Couldn’t save the page content";
        }
      }
      return { created, images: results, content_error: contentError };
    },
  },
  {
    name: "update_doc",
    title: "Edit a docs page",
    description: `Replace a page's text and/or rename it. ${PLAIN_TEXT_NOTE} For formatting, save Tiptap JSON with api_request POST /docs/{id}/content. People editing the page live see the change merge in; older versions stay in the page history.`,
    scope: "write",
    inputSchema: { type: "object", properties: { doc_id: str("Page id"), text: str("New full text of the page"), title: str("New title") }, required: ["doc_id"] },
    run: async (ctx, a) => {
      if (a.text === undefined && !a.title) throw new ToolError("Give new text or a new title.");
      if (a.text !== undefined) await writeDoc(ctx, a.doc_id ?? "", a.text, a.title);
      else await ctx.api.call(docRoute.PATCH, "PATCH", `/api/v1/docs/${a.doc_id}`, { id: a.doc_id ?? "" }, { title: a.title });
      return { updated: a.doc_id };
    },
  },
  {
    name: "delete_doc",
    title: "Move a docs page to the trash",
    description: "Move a page and its sub-pages to the trash. Editors can restore them for 30 days.",
    scope: "delete",
    inputSchema: { type: "object", properties: { doc_id: str("Page id") }, required: ["doc_id"] },
    run: async (ctx, a) => {
      await ctx.api.call(docRoute.DELETE, "DELETE", `/api/v1/docs/${a.doc_id}`, { id: a.doc_id ?? "" });
      return { trashed: a.doc_id };
    },
  },

  /* ------------------------------------------------------------ automations (1.0.0) */
  {
    name: "flow_reference",
    title: "How flows are built",
    description:
      "Read this before creating or changing a flow. Gives the flow format (a graph of a trigger node and steps joined by edges), every trigger, condition and action, " +
      "the smart values for messages, and, for a project, the ids of its statuses, types, labels, priorities and people to use in the graph.",
    scope: "read",
    inputSchema: { type: "object", properties: { project: str("Project key, to get the ids to use in that project's flows") } },
    run: async (ctx, a) => {
      let project: unknown;
      if (a.project) {
        const key = String(a.project).toUpperCase();
        const meta = await ctx.meta(key);
        const people = await ctx.people();
        project = {
          key,
          statuses: meta.statuses.map((x) => ({ id: x.id, name: x.name, group: x.category })),
          types: meta.types.filter((t) => !t.hidden).map((x) => ({ id: x.id, name: x.name })),
          labels: meta.labels.map((x) => ({ id: x.id, name: x.name })),
          sprints: meta.sprints.map((x) => ({ id: x.id, name: x.name })),
          people: people.slice(0, 200).map((x) => ({ id: x.user_id, name: x.display_name })),
        };
      }
      return {
        rules: [
          "Exactly one trigger node (type trigger, id trigger_1). Every other node is reached from it by edges; no loops in the graph.",
          "Condition and branch nodes have two exits: sourceHandle \"yes\" and \"no\". Approval nodes have \"approved\", \"rejected\" and \"timeout\". Others use sourceHandle null.",
          "Flows you create or change are saved switched OFF, or as a draft if the flow is on. Ask the person to review it on the canvas. Only turn a flow on when they say so.",
          "Test a flow with flow_dry_run before suggesting that the person turns it on.",
          "Use ids from the project section below, never names, for statuses, types, labels and people. People can also be {kind: assignee | reporter | actor | lead | watchers}.",
        ],
        triggers: TRIGGERS,
        condition_fields: CONDITION_FIELDS,
        condition_ops: CONDITION_OPS,
        actions: ACTIONS,
        smart_values: SMART_VALUES,
        graph_schema: schemaOf(graphSchema),
        example: {
          nodes: [
            { id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind: "item.created" } },
            { id: "condition_2", type: "condition", position: { x: 0, y: 160 }, conditions: { match: "all", rules: [{ kind: "field", field: "priority", op: "is", value: "urgent" }] } },
            { id: "action_3", type: "action", position: { x: -160, y: 320 }, action: { kind: "notify", people: [{ kind: "lead" }], message: "Urgent: {{ticket.key}} {{ticket.title}}" } },
          ],
          edges: [
            { id: "e1", source: "trigger_1", target: "condition_2", sourceHandle: null },
            { id: "e2", source: "condition_2", target: "action_3", sourceHandle: "yes" },
          ],
        },
        project,
      };
    },
  },
  {
    name: "list_flows",
    title: "List flows",
    description: "A project's automation flows: name, trigger, on or off, health and runs in the last day.",
    scope: "read",
    inputSchema: { type: "object", properties: { project: str("Project key") }, required: ["project"] },
    run: async (ctx, a) => {
      const key = String(a.project).toUpperCase();
      type F = { id: string; name: string; description: string | null; enabled: boolean; trigger_kind: string; health: string; made_by_ai: boolean; draft_graph: unknown; last_run_at: string | null };
      const r = await ctx.api.call<{ flows: F[]; can_manage: boolean; paused: boolean; workspace_enabled: boolean; ai_can_enable: boolean }>(flowsRoute.GET, "GET", `/api/v1/projects/${key}/automations`, { key });
      return {
        can_manage: r.can_manage,
        project_paused: r.paused || undefined,
        workspace_off: !r.workspace_enabled || undefined,
        ai_can_turn_on: r.ai_can_enable,
        flows: r.flows.map((f) => ({ id: f.id, name: f.name, description: f.description, on: f.enabled, trigger: f.trigger_kind, health: f.health, has_draft: !!f.draft_graph || undefined, made_by_ai: f.made_by_ai || undefined, last_run_at: f.last_run_at })),
      };
    },
  },
  {
    name: "get_flow",
    title: "Get a flow",
    description: "One flow in full: its graph (trigger and steps), any draft waiting for review, and its last runs.",
    scope: "read",
    inputSchema: { type: "object", properties: { flow_id: str("Flow id from list_flows") }, required: ["flow_id"] },
    run: async (ctx, a) => {
      const id = String(a.flow_id);
      const r = await ctx.api.call<{ flow: Record<string, unknown>; runs: { id: string; status: string; created_at: string; error: string | null }[]; project: { key: string } | null }>(flowRoute.GET, "GET", `/api/v1/automations/${id}`, { id });
      const f = r.flow;
      return {
        id: f.id, name: f.name, description: f.description, on: f.enabled, version: f.version, health: f.health, health_detail: f.health_detail,
        project: r.project?.key, graph: f.graph, draft_graph: f.draft_graph ?? undefined,
        last_runs: r.runs.slice(0, 10).map((x) => ({ id: x.id, status: x.status, at: x.created_at, error: x.error ?? undefined })),
      };
    },
  },
  {
    name: "create_flow",
    title: "Create a flow",
    description:
      "Create an automation flow in a project from a graph (see flow_reference), or copy a template with use_flow_template. " +
      "The flow is saved switched off. Tell the person it's ready to review in the project's Automations tab.",
    scope: "write",
    inputSchema: {
      type: "object",
      properties: { project: str("Project key"), name: str("Flow name"), description: str("What the flow does, in one or two sentences"), graph: { type: "object", description: "The flow graph: nodes and edges (see flow_reference)" } },
      required: ["project", "name", "graph"],
    },
    run: async (ctx, a) => {
      const key = String(a.project).toUpperCase();
      const r = await ctx.api.call<{ flow: { id: string; name: string; enabled: boolean } }>(flowsRoute.POST, "POST", `/api/v1/projects/${key}/automations`, { key }, { name: a.name, description: a.description || undefined, graph: a.graph });
      return { created: { id: r.flow.id, name: r.flow.name, on: r.flow.enabled }, review: `/p/${key}/automations/${r.flow.id}`, next: "Ask the person to look at it on the canvas. Offer flow_dry_run to test it." };
    },
  },
  {
    name: "update_flow",
    title: "Change a flow",
    description:
      "Change a flow's name, description or graph. On a flow that's on, a new graph is kept as a draft the person reviews and applies on the canvas (\"Use this version\"); the running flow doesn't change until then.",
    scope: "write",
    inputSchema: {
      type: "object",
      properties: { flow_id: str("Flow id"), name: str("New name"), description: str("New description"), graph: { type: "object", description: "The whole new graph (see flow_reference)" } },
      required: ["flow_id"],
    },
    run: async (ctx, a) => {
      const id = String(a.flow_id);
      const cur = await ctx.api.call<{ flow: { version: number } }>(flowRoute.GET, "GET", `/api/v1/automations/${id}`, { id });
      const body: Record<string, unknown> = { version: cur.flow.version };
      if (a.name) body.name = a.name;
      if (a.description !== undefined) body.description = a.description;
      if (a.graph !== undefined) body.graph = a.graph;
      if (Object.keys(body).length === 1) throw new ToolError("Give a name, description or graph to change.");
      const r = await ctx.api.call<{ flow: { id: string; enabled: boolean; version: number }; draft: boolean }>(flowRoute.PATCH, "PATCH", `/api/v1/automations/${id}`, { id }, body);
      return { updated: { id: r.flow.id, on: r.flow.enabled }, saved_as_draft: r.draft || undefined, next: r.draft ? "The flow is on, so your change waits as a draft. The person applies it on the canvas." : undefined };
    },
  },
  {
    name: "flow_dry_run",
    title: "Test a flow",
    description: "Walk through a flow without changing anything: which conditions pass and what each step would do. Give a ticket key to test it on that ticket. Optionally test a graph before saving it.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { flow_id: str("Flow id"), ticket: str("Ticket key to test with, e.g. WL-12"), graph: { type: "object", description: "Optional: a changed graph to test instead of the saved one" } },
      required: ["flow_id"],
    },
    run: async (ctx, a) => {
      const id = String(a.flow_id);
      return ctx.api.call(flowDryRunRoute.POST, "POST", `/api/v1/automations/${id}/dry-run`, { id }, { item: a.ticket || undefined, graph: a.graph || undefined });
    },
  },
  {
    name: "set_flow_on",
    title: "Turn a flow on or off",
    description:
      "Turn a flow on or off. Turning off always works for people who manage automations. Turning on from AI works only if the workspace allows it in Settings › Automations " +
      "and the person can manage automations, and only after the person has said yes in this conversation: send confirm true then.",
    scope: "write",
    inputSchema: { type: "object", properties: { flow_id: str("Flow id"), enabled: { type: "boolean" }, confirm: { type: "boolean", description: "True only after the person said yes to turning it on" } }, required: ["flow_id", "enabled"] },
    run: async (ctx, a) => {
      const id = String(a.flow_id);
      const cur = await ctx.api.call<{ flow: { version: number } }>(flowRoute.GET, "GET", `/api/v1/automations/${id}`, { id });
      const r = await ctx.api.call<{ flow: { id: string; enabled: boolean } }>(flowRoute.PATCH, "PATCH", `/api/v1/automations/${id}`, { id }, { version: cur.flow.version, enabled: !!a.enabled, confirm: a.confirm || undefined });
      return { id: r.flow.id, on: r.flow.enabled };
    },
  },
  {
    name: "list_flow_runs",
    title: "A flow's runs",
    description: "A flow's recent runs, newest first, with status (done, failed, waiting, blocked…) and the ticket. Give run_id instead to get one run's steps.",
    scope: "read",
    inputSchema: { type: "object", properties: { flow_id: str("Flow id"), run_id: str("One run's id, for its step-by-step log"), limit: { type: "integer", minimum: 1, maximum: 100 } } },
    run: async (ctx, a) => {
      if (a.run_id) {
        const runId = String(a.run_id);
        return ctx.api.call(flowRunRoute.GET, "GET", `/api/v1/automations/runs/${runId}`, { runId });
      }
      if (!a.flow_id) throw new ToolError("Give flow_id or run_id.");
      const id = String(a.flow_id);
      const r = await ctx.api.call<{ runs: { id: string; status: string; created_at: string; error: string | null; item?: { number: number; title: string } | null }[]; has_more: boolean }>(flowRunsRoute.GET, "GET", `/api/v1/automations/${id}/runs?limit=${a.limit ?? 20}`, { id });
      return { runs: r.runs.map((x) => ({ id: x.id, status: x.status, at: x.created_at, error: x.error ?? undefined, ticket: x.item ? `#${x.item.number} ${x.item.title}` : undefined })), has_more: r.has_more };
    },
  },
  {
    name: "list_flow_templates",
    title: "Flow templates",
    description: "Ready-made flows a project can copy: built-in templates and ones teams saved.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const r = await ctx.api.call<{ built_in: unknown[]; saved: { id: string; name: string; description: string | null; steps: number }[] }>(flowTemplatesRoute.GET, "GET", "/api/v1/automations/templates");
      return { built_in: r.built_in, saved: r.saved.map((t) => ({ id: t.id, name: t.name, description: t.description, steps: t.steps })) };
    },
  },
  {
    name: "use_flow_template",
    title: "Copy a flow template",
    description: "Copy a template into a project as a new flow (switched off). template is a built-in key from list_flow_templates, or a saved template's id.",
    scope: "write",
    inputSchema: { type: "object", properties: { project: str("Project key"), template: str("Template key or id"), name: str("Optional name for the new flow") }, required: ["project", "template"] },
    run: async (ctx, a) => {
      const key = String(a.project).toUpperCase();
      const r = await ctx.api.call<{ flow: { id: string; name: string } }>(fromTemplateRoute.POST, "POST", `/api/v1/projects/${key}/automations/from-template`, { key }, { template: a.template, name: a.name || undefined });
      return { created: { id: r.flow.id, name: r.flow.name, on: false }, review: `/p/${key}/automations/${r.flow.id}` };
    },
  },

  /* ------------------------------------------------------------ WQL and dashboards (1.0.0) */
  {
    name: "check_wql",
    title: "Check a WQL query",
    description: "Check a WQL query without listing tickets: whether it's valid (and if not, where the mistake is and how to fix it) and how many tickets it finds. Use it while building a query with the person.",
    scope: "read",
    inputSchema: { type: "object", properties: { wql: str("The WQL query") }, required: ["wql"] },
    run: async (ctx, a) => {
      const res = await ctx.api.raw(wqlRoute.GET, "GET", `/api/v1/wql?q=${encodeURIComponent(a.wql ?? "")}&limit=1`);
      const json = (await res.json().catch(() => null)) as { kind?: string; total?: number; error?: { message?: string; details?: { start?: number; end?: number } } } | null;
      if (res.ok) return { valid: true, kind: json?.kind, matches: json?.total };
      const d = json?.error?.details;
      return { valid: false, problem: json?.error?.message ?? `Request failed (${res.status})`, at: d?.start !== undefined ? { start: d.start, end: d.end, text: (a.wql ?? "").slice(d.start, d.end) } : undefined };
    },
  },
  {
    name: "group_tickets",
    title: "Count tickets by a field",
    description:
      "Count the tickets a WQL query finds, grouped by status, status_category, priority, type, project, assignee, label, sprint, milestone, due_week, created_week or done_week, optionally split by a second field. " +
      "measure is count (tickets), points or hours. Good for answering questions like \"open bugs per person\" and for building chart widgets.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { wql: str("The WQL query"), by: { type: "string", enum: WQL_GROUP_VALUES }, measure: { type: "string", enum: WQL_MEASURE_VALUES }, split: { type: "string", enum: WQL_GROUP_VALUES, description: "Optional second grouping" } },
      required: ["wql", "by"],
    },
    run: async (ctx, a) => ctx.api.call(wqlGroupRoute.GET, "GET", `/api/v1/wql/group?q=${encodeURIComponent(a.wql ?? "")}&by=${encodeURIComponent(a.by ?? "status")}&measure=${encodeURIComponent(a.measure ?? "count")}${a.split ? `&split=${encodeURIComponent(a.split)}` : ""}`),
  },
  {
    name: "list_dashboards",
    title: "List dashboards",
    description: "This person's dashboards and ones shared with them, with their widgets. Only their own dashboards can be changed.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      type D = { id: string; name: string; widgets: DashboardWidget[]; mine: boolean; owner?: { display_name: string } | null };
      const r = await ctx.api.call<{ dashboards: D[]; shared: D[]; current_id: string }>(dashboardsRoute.GET, "GET", "/api/v1/dashboards");
      const brief = (d: D) => ({ id: d.id, name: d.name, mine: d.mine, owner: d.owner?.display_name, widgets: d.widgets.map((w) => ({ id: w.id, kind: w.kind, title: w.title, size: w.size })) });
      return { current_id: r.current_id, dashboards: [...r.dashboards.map(brief), ...r.shared.map(brief)] };
    },
  },
  {
    name: "widget_reference",
    title: "Widget kinds",
    description: "The widgets a dashboard can hold, their sizes, and the ready-made chart templates. Read before add_widget.",
    scope: "read",
    inputSchema: { type: "object", properties: {} },
    run: async () => ({
      kinds: WIDGETS.filter((w) => DASHBOARD_KINDS.includes(w.kind)).map((w) => ({ kind: w.kind, label: w.label, what: w.description, sizes: w.sizes })),
      sizes: WIDGET_SIZES.map((s) => ({ size: s.value, label: s.label })),
      wql_chart: { by: WQL_GROUP_VALUES, measure: WQL_MEASURE_VALUES, chart: WQL_CHART_VALUES, split: "for chart stacked: a second grouping" },
      wql_compare: { wql: "first query", wql2: "second query", label: "name of the first", label2: "name of the second", chart: "number for two totals, bar to compare by a grouping", by: WQL_GROUP_VALUES },
      wql_table: { wql: "the query (ORDER BY sets the order)", columns: TABLE_COLUMN_VALUES },
      chart_templates: CHART_TEMPLATES.map((t) => ({ template: t.key, kind: t.kind ?? "wql_chart", title: t.title, what: t.description })),
      tips: [
        "For a graph, use kind wql_chart with wql, by, measure and chart. Check the query with check_wql first.",
        "To compare two things (this week vs last week, bugs vs other work), use kind wql_compare with wql, wql2, label and label2.",
        "For a table of tickets, use kind wql_table with wql and columns.",
      ],
    }),
  },
  {
    name: "create_dashboard",
    title: "Create a dashboard",
    description: "Create a new dashboard for this person. It starts with the usual widgets; change them with add_widget, update_widget and arrange_dashboard.",
    scope: "write",
    inputSchema: { type: "object", properties: { name: str("Dashboard name") }, required: ["name"] },
    run: async (ctx, a) => {
      const r = await ctx.api.call<{ dashboard: { id: string; name: string; widgets: DashboardWidget[] } }>(dashboardsRoute.POST, "POST", "/api/v1/dashboards", {}, { name: a.name });
      return { created: { id: r.dashboard.id, name: r.dashboard.name, widgets: r.dashboard.widgets.map((w) => ({ id: w.id, kind: w.kind })) } };
    },
  },
  {
    name: "add_widget",
    title: "Add a widget",
    description: "Add a widget to one of this person's dashboards. Give a chart template key (see widget_reference), or kind with its settings. It gets a sensible size and the first free place on the grid unless you give layout. Small number tiles suit w 3, charts w 6, tables w 6 to 12. The open dashboard page shows it within a few seconds.",
    scope: "write",
    inputSchema: {
      type: "object",
      properties: {
        dashboard_id: str("Dashboard id from list_dashboards"),
        template: str("A chart template key, e.g. open_by_assignee"),
        kind: str("Widget kind, e.g. wql_chart, wql, throughput, breakdown"),
        title: str("Optional title"),
        size: { type: "string", enum: WIDGET_SIZES.map((s) => s.value) },
        wql: str("For wql and wql_chart: the query"),
        by: { type: "string", enum: WQL_GROUP_VALUES, description: "For wql_chart: group by" },
        measure: { type: "string", enum: WQL_MEASURE_VALUES, description: "For wql_chart: what to count" },
        chart: { type: "string", enum: WQL_CHART_VALUES, description: "For wql_chart: how to draw it" },
        split: { type: "string", enum: WQL_GROUP_VALUES, description: "For wql_chart with chart stacked: the second grouping" },
        wql2: str("For wql_compare: the second query"),
        label: str("For wql_compare: the name of the first side"),
        label2: str("For wql_compare: the name of the second side"),
        columns: { type: "array", items: { type: "string", enum: TABLE_COLUMN_VALUES }, description: "For wql_table: the columns, in order" },
        group: str("For breakdown: what to group by"),
        layout: {
          type: "object",
          description: "Optional place on the 12-column grid: x (0-11), y (order from the top; cards pack upward), w (columns, 2-12), and height in pixels only to fix the height (leave it out and the card is as tall as its content). Leave layout out to place it in the first gap that fits.",
          properties: { x: { type: "integer" }, y: { type: "integer" }, w: { type: "integer" }, height: { type: "integer" } },
        },
      },
      required: ["dashboard_id"],
    },
    run: async (ctx, a) => {
      const id = String(a.dashboard_id);
      const cur = await ctx.api.call<{ dashboard: { version: number; widgets: DashboardWidget[] } }>(dashboardRoute.GET, "GET", `/api/v1/dashboards/${id}`, { id });
      let w: Record<string, unknown>;
      if (a.template) {
        const t = CHART_TEMPLATES.find((x) => x.key === a.template);
        if (!t) throw new ToolError(`No chart template "${a.template}". Options: ${CHART_TEMPLATES.map((x) => x.key).join(", ")}.`);
        const kind = t.kind ?? "wql_chart";
        w = { kind, title: a.title || t.title, wql: t.wql, wql2: t.wql2, label: t.label, label2: t.label2, columns: t.columns, split: t.split, by: kind === "wql_compare" && t.chart === "number" ? undefined : t.group, measure: t.measure, chart: t.chart, size: a.size ?? (kind === "wql_table" ? "l" : kind === "wql_chart" && t.chart === "number" ? "s" : "m") };
      } else {
        if (!a.kind) throw new ToolError("Give template or kind.");
        const def = WIDGETS.find((x) => x.kind === a.kind);
        if (!def || !DASHBOARD_KINDS.includes(def.kind)) throw new ToolError(`"${a.kind}" can't go on a dashboard. See widget_reference.`);
        w = { kind: a.kind, size: a.size ?? def.defaultSize, title: a.title || undefined, wql: a.wql || undefined, by: a.by || undefined, measure: a.measure || undefined, chart: a.chart || undefined, group: a.group || undefined, split: a.split || undefined, wql2: a.wql2 || undefined, label: a.label || undefined, label2: a.label2 || undefined, columns: a.columns?.length ? a.columns : undefined };
      }
      const place = layoutArg(a.layout);
      if (place) w.size = sizeForCols(String(w.kind), place.w);
      const widget = { id: newWidgetId(), ...Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined)), ...(place ? { layout: place } : {}) } as DashboardWidget;
      // A dashboard nobody has arranged keeps its classic grid: only place cards once one has a place.
      const arranged = !!place || cur.dashboard.widgets.some((x) => x.layout);
      const all = arranged ? withLayout([...cur.dashboard.widgets, widget]) : [...cur.dashboard.widgets, widget];
      const r = await ctx.api.call<{ dashboard: { widgets: DashboardWidget[] } }>(dashboardRoute.PATCH, "PATCH", `/api/v1/dashboards/${id}`, { id }, { version: cur.dashboard.version, widgets: all });
      return { added: all[all.length - 1], widgets: r.dashboard.widgets.length };
    },
  },
  {
    name: "update_widget",
    title: "Change or remove a widget",
    description: "Change a widget's title, size, place on the grid (layout) or settings (wql, by, measure, chart, group), or remove it with remove true.",
    scope: "write",
    inputSchema: {
      type: "object",
      properties: {
        dashboard_id: str("Dashboard id"),
        widget_id: str("Widget id from list_dashboards"),
        remove: { type: "boolean" },
        title: str("New title"),
        size: { type: "string", enum: WIDGET_SIZES.map((s) => s.value) },
        wql: str("New query"),
        by: { type: "string", enum: WQL_GROUP_VALUES },
        measure: { type: "string", enum: WQL_MEASURE_VALUES },
        chart: { type: "string", enum: WQL_CHART_VALUES },
        split: { type: "string", enum: WQL_GROUP_VALUES },
        wql2: str("For wql_compare: the second query"),
        label: str("For wql_compare: the name of the first side"),
        label2: str("For wql_compare: the name of the second side"),
        columns: { type: "array", items: { type: "string", enum: TABLE_COLUMN_VALUES } },
        group: str("For breakdown: what to group by"),
        layout: {
          type: "object",
          description: "Optional place on the 12-column grid: x (0-11), y (order from the top; cards pack upward), w (columns, 2-12), and height in pixels only to fix the height (leave it out and the card is as tall as its content). Leave layout out to place it in the first gap that fits.",
          properties: { x: { type: "integer" }, y: { type: "integer" }, w: { type: "integer" }, height: { type: "integer" } },
        },
      },
      required: ["dashboard_id", "widget_id"],
    },
    run: async (ctx, a) => {
      const id = String(a.dashboard_id);
      const cur = await ctx.api.call<{ dashboard: { version: number; widgets: DashboardWidget[] } }>(dashboardRoute.GET, "GET", `/api/v1/dashboards/${id}`, { id });
      const found = cur.dashboard.widgets.find((w) => w.id === a.widget_id);
      if (!found) throw new ToolError(`No widget ${a.widget_id} on this dashboard. Use list_dashboards to see the ids.`);
      const next = a.remove
        ? cur.dashboard.widgets.filter((w) => w.id !== a.widget_id)
        : cur.dashboard.widgets.map((w) =>
            w.id !== a.widget_id
              ? w
              : ({
                  ...w,
                  ...Object.fromEntries(Object.entries({ title: a.title, size: a.size, wql: a.wql, by: a.by, measure: a.measure, chart: a.chart, group: a.group, split: a.split, wql2: a.wql2, label: a.label, label2: a.label2, columns: a.columns }).filter(([, v]) => v !== undefined)),
                  // A new size without a place: let the grid find room for the new width.
                  ...(layoutArg(a.layout) ? { layout: layoutArg(a.layout), size: sizeForCols(w.kind, layoutArg(a.layout)!.w) } : a.size ? { layout: undefined } : {}),
                } as DashboardWidget),
          );
      const laid = next.some((w) => w.layout) ? withLayout(next) : next;
      await ctx.api.call(dashboardRoute.PATCH, "PATCH", `/api/v1/dashboards/${id}`, { id }, { version: cur.dashboard.version, widgets: laid });
      return a.remove ? { removed: a.widget_id } : { updated: laid.find((w) => w.id === a.widget_id) };
    },
  },
  {
    name: "arrange_dashboard",
    title: "Rename or reorder a dashboard",
    description: "Rename a dashboard, or put its widgets in a new order by listing widget ids (widgets you leave out keep their place at the end). A new order lays the grid out again from the top, in that order, keeping each widget's size.",
    scope: "write",
    inputSchema: { type: "object", properties: { dashboard_id: str("Dashboard id"), name: str("New name"), widget_order: { type: "array", items: { type: "string" }, description: "Widget ids in the new order" } }, required: ["dashboard_id"] },
    run: async (ctx, a) => {
      const id = String(a.dashboard_id);
      const cur = await ctx.api.call<{ dashboard: { version: number; widgets: DashboardWidget[] } }>(dashboardRoute.GET, "GET", `/api/v1/dashboards/${id}`, { id });
      const body: Record<string, unknown> = { version: cur.dashboard.version };
      if (a.name) body.name = a.name;
      if (Array.isArray(a.widget_order)) {
        const order = a.widget_order.map(String);
        const first = order.map((wid) => cur.dashboard.widgets.find((w) => w.id === wid)).filter((w): w is DashboardWidget => !!w);
        const keepSize = (w: DashboardWidget) => ({ ...w, layout: undefined, ...(w.layout ? { size: sizeForCols(w.kind, w.layout.w) } : {}) });
        const ordered = [...first, ...cur.dashboard.widgets.filter((w) => !order.includes(w.id))].map(keepSize) as DashboardWidget[];
        const heights = new Map(cur.dashboard.widgets.map((w) => [w.id, w.layout?.height]));
        body.widgets = cur.dashboard.widgets.some((w) => w.layout) ? withLayout(ordered).map((w) => (heights.get(w.id) ? { ...w, layout: { ...w.layout!, height: heights.get(w.id)! } } : w)) : ordered;
      }
      if (Object.keys(body).length === 1) throw new ToolError("Give a name or widget_order.");
      const r = await ctx.api.call<{ dashboard: { name: string; widgets: DashboardWidget[] } }>(dashboardRoute.PATCH, "PATCH", `/api/v1/dashboards/${id}`, { id }, body);
      return { name: r.dashboard.name, widgets: r.dashboard.widgets.map((w) => w.id) };
    },
  },
  {
    name: "api_reference",
    title: "Workloop API reference",
    description:
      "Find the Workloop action to run with api_request, one step at a time to keep answers small: " +
      "call with no arguments for the groups (tickets, projects, sprints, docs, forms, people…), then with group for that group's actions, then with path (and method) for one action's exact inputs. " +
      "search jumps straight to actions whose path or description has a word.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        group: str("A group id from the list of groups, e.g. tickets, docs, planning"),
        search: str("A word to filter by, e.g. sprint, member, invite, label"),
        path: str("One path from the list, e.g. /projects/[key]/sprints"),
        method: { type: "string", enum: ["GET", "POST", "PATCH", "PUT", "DELETE"] },
      },
    },
    run: async (_ctx, a) => {
      if (a.path) {
        const entry = API_ROUTES.find((r) => r.path === a.path);
        if (!entry) throw new ToolError(`No action at ${a.path}. Call api_reference without arguments to find it.`);
        const mod = await entry.load();
        return entry.methods
          .filter((m) => !a.method || m.method === a.method)
          .map((m) => {
            const meta = (mod[m.method] as { wl?: { auth: string; body?: ZodType; query?: ZodType; params?: ZodType } } | undefined)?.wl;
            return {
              method: m.method,
              path: entry.path,
              what: m.doc,
              who: meta?.auth ?? "user",
              needs_permission: scopeFor(m.method),
              params: schemaOf(meta?.params),
              query: schemaOf(meta?.query),
              body: schemaOf(meta?.body),
            };
          });
      }
      const actions = (routes: typeof API_ROUTES) => routes.flatMap((r) => r.methods.map((m) => ({ method: m.method, path: r.path, what: firstSentence(m.doc) })));
      if (a.group) {
        const g = API_GROUPS.find((x) => x.id === a.group);
        if (!g) throw new ToolError(`No group ${a.group}. Call api_reference without arguments to see the groups.`);
        return { group: g.id, name: g.name, actions: actions(API_ROUTES.filter((r) => groupOf(r.path) === g)), next: "Call api_reference with path (and method) for an action's exact inputs." };
      }
      if (a.search) {
        const q = String(a.search).toLowerCase();
        return API_ROUTES.flatMap((r) =>
          r.methods.filter((m) => r.path.toLowerCase().includes(q) || m.doc.toLowerCase().includes(q)).map((m) => ({ method: m.method, path: r.path, what: firstSentence(m.doc) })),
        );
      }
      return {
        groups: API_GROUPS.map((g) => ({ group: g.id, name: g.name, what: g.what, actions: API_ROUTES.filter((r) => groupOf(r.path) === g).reduce((n, r) => n + r.methods.length, 0) })),
        next: "Call api_reference with group for that group's actions.",
      };
    },
  },
  {
    name: "api_request",
    title: "Run a Workloop action",
    description:
      "Run any action from api_reference as this person: read (GET), create or change (POST, PATCH, PUT) or delete (DELETE). " +
      "Fill path parameters in the path, e.g. /projects/WL/sprints. The same permission checks as the app apply. DELETE and some POST actions remove or change data for everyone: confirm with the user first.",
    scope: "read",
    destructive: true,
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string", enum: ["GET", "POST", "PATCH", "PUT", "DELETE"] },
        path: str("Path with values filled in, e.g. /projects/WL/items/12"),
        query: { type: "object", description: "Query string values", additionalProperties: { type: ["string", "number", "boolean"] } },
        body: { type: "object", description: "JSON body for POST, PATCH, PUT and DELETE" },
      },
      required: ["method", "path"],
    },
    run: async (ctx, a) => {
      const method = String(a.method).toUpperCase();
      const why = scopeFor(method) === "read" ? null : refusal(ctx.auth, method);
      if (why) throw new ToolError(why);
      if (!ctx.auth.scopes.includes(scopeFor(method))) throw new ToolError(refusal(ctx.auth, method) ?? `This token doesn't have the ${scopeFor(method)} permission.`);
      const path = String(a.path).replace(/^\/?api\/v1/, "").replace(/\?.*$/, "");
      const found = matchRoute(path.startsWith("/") ? path : `/${path}`);
      if (!found) throw new ToolError(`No action at ${path}. Use api_reference to find the right path.`);
      const mod = await found.entry.load();
      const handler = mod[method];
      if (!handler) throw new ToolError(`${path} doesn't support ${method}. It supports ${found.entry.methods.map((m) => m.method).join(", ")}.`);
      const qs = a.query && typeof a.query === "object" ? `?${new URLSearchParams(Object.entries(a.query).map(([k, v]) => [k, String(v)]))}` : "";
      const res = await ctx.api.raw(handler, method, `/api/v1${path}${qs}`, found.params, method === "GET" ? undefined : (a.body ?? {}));
      const location = res.headers.get("location");
      const text = await res.text();
      let body: unknown = text;
      try { body = text ? JSON.parse(text) : null; } catch { /* plain text */ }
      if (!res.ok && res.status !== 302) {
        const msg = (body as { error?: { message?: string } })?.error?.message ?? `Request failed (${res.status})`;
        throw new ToolError(`${res.status}: ${msg}`);
      }
      return location ? { status: res.status, link: location } : { status: res.status, body };
    },
  },
];

/** Replace a page's content through the same save path the editor uses (merges with live editors). */
async function writeDoc(ctx: Ctx, docId: string, text: string, title?: string, images: AttachedImage[] = []) {
  const detail = await ctx.api.call<{ ydoc_state?: string | null }>(docRoute.GET, "GET", `/api/v1/docs/${docId}`, { id: docId });
  const content = withInlineImages(text, images);
  const { update } = restoreState(detail.ydoc_state ? fromB64(detail.ydoc_state) : null, content);
  await ctx.api.call(docSaveRoute.POST, "POST", `/api/v1/docs/${docId}/save`, { id: docId }, { update: toB64(update), content, ...(title ? { title } : {}) });
}

function schemaOf(s?: ZodType) {
  if (!s) return undefined;
  try {
    const j = z.toJSONSchema(s, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    delete j.$schema;
    return j;
  } catch {
    return "see the app";
  }
}

function matchRoute(path: string) {
  const parts = path.split("/").filter(Boolean);
  let best: { entry: (typeof API_ROUTES)[number]; params: Record<string, string>; dyn: number } | null = null;
  for (const entry of API_ROUTES) {
    const segs = entry.path.split("/").filter(Boolean);
    if (segs.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let dyn = 0;
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const m = /^\[(.+)\]$/.exec(segs[i]!);
      if (m) { params[m[1]!] = decodeURIComponent(parts[i]!); dyn++; }
      else if (segs[i] !== parts[i]) { ok = false; break; }
    }
    if (ok && (!best || dyn < best.dyn)) best = { entry, params, dyn };
  }
  return best;
}

export function listTools(auth: McpAuth) {
  return TOOLS.filter((t) => auth.scopes.includes(t.scope)).map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: t.scope === "read", destructiveHint: t.scope === "delete" || !!t.destructive, openWorldHint: false },
  }));
}

export async function callTool(auth: McpAuth, origin: string, name: string, args: unknown) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new ToolError(`Unknown tool "${name}"`);
  const why = tool.scope === "read" ? null : refusal(auth, tool.scope === "delete" ? "DELETE" : "POST");
  if (why) throw new ToolError(why);
  if (!auth.scopes.includes(tool.scope)) throw new ToolError(refusal(auth, tool.scope === "read" ? "GET" : tool.scope === "delete" ? "DELETE" : "POST") ?? `This token doesn't have the ${tool.scope} permission.`);
  return tool.run(new Ctx(auth, origin), (args ?? {}) as ToolArgs);
}
