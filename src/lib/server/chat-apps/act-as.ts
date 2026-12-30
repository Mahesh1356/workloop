import "server-only";
import { appUrl } from "@/lib/server/app-url";
import { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/server/supabase";
import { attachMcpAuth, dbAs, type McpAuth } from "@/lib/server/mcp-auth";
import type { WorkspaceRole } from "@/lib/api/route";
import { env } from "@/lib/server/env";
import { textToTiptap } from "@/lib/shared/tiptap-text";
import * as itemsRoute from "@/app/api/v1/projects/[key]/items/route";
import * as projectsRoute from "@/app/api/v1/projects/route";

export class ChatError extends Error {}

export type Person = { user_id: string; email: string; display_name: string; workspace_role: WorkspaceRole };

/**
 * The Workloop person behind a chat account, matched by email address. People who aren't
 * in Workloop, or are turned off, can't create anything.
 */
export async function personByEmail(email: string | null | undefined): Promise<Person> {
  const e = (email ?? "").trim().toLowerCase();
  if (!e) throw new ChatError("Workloop couldn't read your email address from the chat app, so it can't tell who you are in Workloop.");
  const { data, error } = await createServiceClient()
    .from("profiles")
    .select("user_id,email,display_name,workspace_role,deactivated_at")
    .ilike("email", e)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.deactivated_at) throw new ChatError(`No Workloop account uses ${e}. Ask an admin to invite you, then try again.`);
  return { user_id: data.user_id, email: data.email, display_name: data.display_name, workspace_role: data.workspace_role };
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Calls the app's own API in-process as one person, so every permission check and history entry is the app's. */
export async function asPerson(p: Person, via: string) {
  if (!env.supabaseJwtSecret) throw new ChatError("Workloop needs SUPABASE_JWT_SECRET on the server to act for chat apps.");
  const auth: McpAuth = {
    tokenId: via,
    readOnly: false,
    scopes: ["read", "write"],
    via: "token",
    db: await dbAs(p.user_id),
    user: { id: p.user_id, email: p.email, role: p.workspace_role, displayName: p.display_name, aal: "aal2", hasMfa: false },
  };
  const origin = (await appUrl()) ?? "http://localhost:3000";
  async function call<T = unknown>(handler: unknown, method: string, path: string, params: Record<string, string> = {}, body?: unknown): Promise<T> {
    const req = new NextRequest(new URL(path, origin), {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    attachMcpAuth(req, auth);
    const res = await (handler as Handler)(req, { params: Promise.resolve(params) });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new ChatError(json?.error?.message ?? `Request failed (${res.status})`);
    return json as T;
  }
  return {
    person: p,
    /** Projects this person can create tickets in. */
    async projects(): Promise<{ key: string; name: string }[]> {
      const r = await call<{ projects: { key: string; name: string; archived_at: string | null; my_role: string | null }[] }>(projectsRoute.GET, "GET", "/api/v1/projects");
      return (r.projects ?? []).filter((x) => !x.archived_at && x.my_role && x.my_role !== "viewer").map((x) => ({ key: x.key, name: x.name }));
    },
    async createTicket(projectKey: string, title: string, description?: string | null) {
      const key = projectKey.trim().toUpperCase();
      if (!/^[A-Z][A-Z0-9]{1,5}$/.test(key)) throw new ChatError(`"${projectKey}" isn't a project key.`);
      const body: Record<string, unknown> = { title: title.trim().slice(0, 200) || "Untitled" };
      if (description?.trim()) body.description = textToTiptap(description.trim().slice(0, 20_000));
      const r = await call<{ item: { id: string; number: number; title: string } }>(itemsRoute.POST, "POST", `/api/v1/projects/${key}/items`, { key }, body);
      return { id: r.item.id, key: `${key}-${r.item.number}`, title: r.item.title, url: await ticketUrl(key, r.item.number) };
    },
  };
}

export async function ticketUrl(projectKey: string, number: number) {
  return new URL(`/p/${projectKey}/items/${number}`, (await appUrl()) ?? "http://localhost:3000").toString();
}

/** "WL-12" from a Workloop ticket link or a bare key. */
export function parseTicketRef(text: string): { key: string; number: number } | null {
  const m = /\/p\/([A-Za-z][A-Za-z0-9]{1,5})\/items\/(\d{1,9})\b/.exec(text) ?? /\b([A-Z][A-Z0-9]{1,5})-(\d{1,9})\b/.exec(text);
  return m ? { key: m[1].toUpperCase(), number: Number(m[2]) } : null;
}

/** Facts about a ticket for link previews. Private-project tickets show no details, because previews are seen by everyone in the chat. */
export async function ticketPreview(key: string, number: number) {
  const svc = createServiceClient();
  const { data: p } = await svc.from("projects").select("id,key,name,visibility,deleted_at").eq("key", key.toUpperCase()).maybeSingle();
  if (!p || p.deleted_at) return null;
  const { data: w } = await svc
    .from("work_items")
    .select("id,number,title,priority,deleted_at,status:statuses(name,category),assignee:profiles!work_items_assignee_id_fkey(display_name)")
    .eq("project_id", p.id)
    .eq("number", number)
    .maybeSingle();
  if (!w || w.deleted_at) return null;
  const url = await ticketUrl(p.key, number);
  if (p.visibility !== "workspace") return { key: `${p.key}-${number}`, url, private: true as const };
  const status = (w.status as unknown as { name: string } | null)?.name ?? null; // PostgREST embed
  const assignee = (w.assignee as unknown as { display_name: string } | null)?.display_name ?? null;
  return { key: `${p.key}-${number}`, url, private: false as const, title: w.title, status, assignee, priority: w.priority, project: p.name };
}
