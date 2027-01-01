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
