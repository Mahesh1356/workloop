import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Json } from "@/lib/db/types";
import { ApiError, badRequest, forbidden, fromDbError, notFound } from "@/lib/api/errors";
import {
  MAX_FLOWS_PER_PROJECT,
  autoLayout,
  checkGraph,
  graphSchema,
  referencedIds,
  triggerOf,
  type FlowGraph,
} from "@/lib/shared/automations/graph";
import { findTemplate, type TemplateProject } from "@/lib/shared/automations/templates";
import { checkWql } from "@/lib/shared/wql/check";
import { WqlError } from "@/lib/shared/wql/parse";
import { createServiceClient, type Db } from "@/lib/server/supabase";

/**
 * Saving flows: structure checks, project checks (every id must belong to the flow's
 * project), permission checks (a flow can't do what its editor couldn't do) and the
 * incoming-webhook address.
 */

export const RULE_SELECT =
  "id,project_id,name,description,enabled,trigger_kind,graph,draft_graph,draft_by,draft_at,made_by_ai,template_key,webhook_token_prefix,health,health_detail,last_run_at,created_by,updated_by,version,created_at,updated_at";

/** Permissions the editor needs for each kind of step. */
const ACTION_PERMS: Record<string, string[]> = {
  set_status: ["tickets.transition", "tickets.edit"],
  assign: ["tickets.assign"],
  set_priority: ["tickets.edit"],
  set_due_date: ["tickets.edit"],
  set_field: ["tickets.edit"],
  add_labels: ["tickets.edit"],
  remove_labels: ["tickets.edit"],
  comment: ["comments.add"],
  create_item: ["tickets.create"],
  move_sprint: ["sprints.manage", "tickets.edit"],
  move_unfinished: ["sprints.manage"],
  add_watchers: ["tickets.edit"],
  notify: [],
  post_channel: ["project.integrations"],
  webhook: ["project.integrations"],
};

export async function projectPerms(db: Db, projectId: string): Promise<string[]> {
  const { data, error } = await db.rpc("my_project_permissions", { p_project: projectId });
  if (error) throw fromDbError(error);
  return (data ?? []) as string[];
}

export async function needManage(db: Db, projectId: string): Promise<string[]> {
  const perms = await projectPerms(db, projectId);
  if (!perms.includes("automations.manage")) throw forbidden("Only project admins and people with \"Manage automations\" can change flows");
  return perms;
}

/** Parse and check a flow for this project. Throws a 400 listing every problem. */
export async function validateGraph(svc: Db, projectId: string, raw: unknown, perms: string[]): Promise<FlowGraph> {
  const parsed = graphSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest("The flow's steps aren't valid", { problems: parsed.error.issues.slice(0, 20).map((i) => ({ message: `${i.path.join(".")}: ${i.message}` })) });
  }
  let g = parsed.data;
  // Flows made without positions (by AI) get a tidy layout.
  if (g.nodes.length > 1 && g.nodes.every((n) => n.position.x === 0 && n.position.y === 0)) g = autoLayout(g);
  // A new flow may be saved with just its trigger (it stays off until it has a step).
  const problems = checkGraph(g).filter((p) => !(g.nodes.length === 1 && p.message === "Connect the trigger to a next step"));

  // WQL must parse.
  for (const n of g.nodes) {
    const queries: string[] = [];
    if (n.type === "trigger" && n.trigger.wql) queries.push(n.trigger.wql);
    const conds = n.type === "condition" || n.type === "branch" ? n.conditions : n.type === "wait" ? n.wait.conditions : undefined;
    for (const c of conds?.rules ?? []) if (c.kind === "wql") queries.push(c.query);
    for (const q of queries) {
      try {
        const c = checkWql(q);
        if (c.kind !== "ticket") problems.push({ nodeId: n.id, message: "A WQL query in a flow must find tickets" });
      } catch (e) {
        problems.push({ nodeId: n.id, message: `WQL: ${e instanceof WqlError ? e.message : "can't read the query"}` });
      }
    }
  }

  // Every id must belong to this project.
  const ids = referencedIds(g);
  const check = async (table: "statuses" | "labels" | "sprints" | "work_item_types" | "custom_fields" | "notification_channels", list: string[], what: string) => {
    if (!list.length) return;
    const r = await svc.from(table).select("id").in("id", list).eq("project_id", projectId);
    if (r.error) throw fromDbError(r.error);
    const found = new Set((r.data ?? []).map((x: { id: string }) => x.id));
    const missing = list.filter((x) => !found.has(x));
    if (missing.length) problems.push({ message: `${missing.length} ${what} ${missing.length === 1 ? "isn't" : "aren't"} in this project` });
  };
  await Promise.all([
    check("statuses", ids.statuses, "status(es)"),
    check("labels", ids.labels, "label(s)"),
    check("sprints", ids.sprints, "sprint(s)"),
    check("work_item_types", ids.types, "ticket type(s)"),
    check("custom_fields", ids.fields, "field(s)"),
    check("notification_channels", ids.channels, "chat channel(s)"),
  ]);
  if (ids.people.length) {
    const r = await svc.rpc("automation_people_in_project", { p_project: projectId, p_users: ids.people });
    const ok = new Set((r.data ?? []) as string[]);
    const missing = ids.people.filter((x) => !ok.has(x));
    if (missing.length) problems.push({ message: `${missing.length} person(s) in this flow can't see this project` });
  }

  // A flow can't do what its editor couldn't.
  const missingPerms = new Set<string>();
  for (const n of g.nodes) {
    if (n.type !== "action") continue;
    const need = ACTION_PERMS[n.action.kind] ?? [];
    if (need.length && !need.some((p) => perms.includes(p))) missingPerms.add(n.action.kind);
  }
  if (missingPerms.size) {
    problems.push({ message: `Your project role doesn't allow these steps: ${[...missingPerms].join(", ")}. A flow can only do what you can do.` });
  }
  if (problems.length) throw badRequest("The flow has problems to fix before it can be saved", { problems });
  return g;
}

export function hashToken(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

/** A new incoming-webhook address token: shown once, only the hash is kept. */
export function newHookToken() {
  const token = `wl_hook_${randomBytes(24).toString("base64url")}`;
  return { token, hash: hashToken(token), prefix: token.slice(0, 14) };
}

export async function countFlows(db: Db, projectId: string): Promise<number> {
  const r = await db.from("automation_rules").select("id", { count: "exact", head: true }).eq("project_id", projectId);
  if (r.error) throw fromDbError(r.error);
  return r.count ?? 0;
}

/**
 * Create a flow. New flows always start switched off; a person with the permission turns
 * them on after a look (and a dry run).
 */
export async function createFlow(
  db: Db,
  projectId: string,
  userId: string,
  input: { name: string; description?: string; graph: unknown; templateKey?: string | null; viaAi: boolean },
) {
  const perms = await needManage(db, projectId);
  if ((await countFlows(db, projectId)) >= MAX_FLOWS_PER_PROJECT) throw badRequest(`A project holds up to ${MAX_FLOWS_PER_PROJECT} flows`);
  const svc = createServiceClient();
  const g = await validateGraph(svc, projectId, input.graph, perms);
  const t = triggerOf(g)!;
  const hook = t.kind === "webhook" ? newHookToken() : null;
  const r = await db
    .from("automation_rules")
    .insert({
      project_id: projectId,
      name: input.name,
      description: input.description ?? "",
      enabled: false,
      trigger_kind: t.kind,
      graph: g as unknown as Json,
      made_by_ai: input.viaAi,
      template_key: input.templateKey ?? null,
      webhook_token_hash: hook?.hash ?? null,
      webhook_token_prefix: hook?.prefix ?? null,
      created_by: userId,
      updated_by: userId,
    })
    .select(RULE_SELECT)
    .single();
  if (r.error) throw fromDbError(r.error);
  return { flow: r.data, webhookToken: hook?.token ?? null };
}

export async function loadFlow(db: Db, id: string) {
  const r = await db.from("automation_rules").select(RULE_SELECT).eq("id", id).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Flow not found");
  return r.data;
}

/**
 * Change a flow. From the AI connection: a change to a flow that's on is kept as a draft
 * until a person uses it, and turning a flow on needs the workspace switch "Let AI turn
 * flows on" and confirm: true (sent after the person said yes in their chat).
 */
export async function updateFlow(
  db: Db,
  id: string,
  userId: string,
  body: { version: number; name?: string; description?: string; graph?: unknown; enabled?: boolean; confirm?: boolean },
  viaAi: boolean,
) {
  const cur = await loadFlow(db, id);
  const perms = await needManage(db, cur.project_id);
  const svc = createServiceClient();
  const patch: Record<string, unknown> = { updated_by: userId };
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;
  let draft = false;
  if (body.graph !== undefined) {
    const g = await validateGraph(svc, cur.project_id, body.graph, perms);
    const t = triggerOf(g)!;
    if (viaAi && cur.enabled) {
      patch.draft_graph = g;
      patch.draft_by = userId;
      patch.draft_at = new Date().toISOString();
      draft = true;
    } else {
      patch.graph = g;
      patch.trigger_kind = t.kind;
      patch.draft_graph = null;
      patch.draft_by = null;
      patch.draft_at = null;
    }
    if (t.kind === "webhook" && !cur.webhook_token_prefix) {
      const hook = newHookToken();
      patch.webhook_token_hash = hook.hash;
      patch.webhook_token_prefix = hook.prefix;
      (patch as { _token?: string })._token = hook.token;
    }
  }
  if (body.enabled !== undefined && body.enabled !== cur.enabled) {
    if (body.enabled && viaAi) {
      const ws = await svc.from("workspace_settings").select("automations_ai_can_enable").eq("id", 1).maybeSingle();
      if (!(ws.data as { automations_ai_can_enable: boolean } | null)?.automations_ai_can_enable) {
        throw forbidden("AI can't turn flows on in this workspace. Open the flow in Workloop and turn it on there, or ask an admin to allow it in Settings › Automations.");
      }
      if (!body.confirm) throw badRequest("Ask the person first, then send confirm: true to turn the flow on.");
    }
    if (body.enabled && cur.draft_graph && !viaAi) {
      // Turning on uses what's live; a pending AI draft stays a draft.
    }
    if (body.enabled && ((patch.graph as FlowGraph | undefined) ?? (cur.graph as unknown as FlowGraph)).nodes.length < 2) {
      throw badRequest("Add at least one step after the trigger before turning the flow on.");
    }
    patch.enabled = body.enabled;
    if (body.enabled) {
      patch.health = "ok";
      patch.health_detail = null;
    }
  }
  const token = (patch as { _token?: string })._token ?? null;
  delete (patch as { _token?: string })._token;
  const r = await db.from("automation_rules").update(patch as never).eq("id", id).eq("version", body.version).select(RULE_SELECT).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) {
    const current = await loadFlow(db, id);
    throw new ApiError("version_conflict", "Someone else saved a newer version of this flow", { current });
  }
  return { flow: r.data, draft, webhookToken: token };
}

/** The project facts a template needs; creates the labels it asks for. */
export async function templateProject(svc: Db, projectId: string, labels: string[]): Promise<TemplateProject> {
  const [st, ty, pr, lb] = await Promise.all([
    svc.from("statuses").select("id,name,category,position").eq("project_id", projectId).order("position"),
    svc.from("work_item_types").select("id,name").eq("project_id", projectId).order("position"),
    svc.from("projects").select("lead_id").eq("id", projectId).single(),
    svc.from("labels").select("id,name").eq("project_id", projectId),
  ]);
  const map: Record<string, string> = {};
  for (const name of labels) {
    const found = (lb.data ?? []).find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (found) map[name] = found.id;
    else {
      const ins = await svc.from("labels").insert({ project_id: projectId, name, color: "#64748b" }).select("id").single();
      if (ins.error) throw fromDbError(ins.error);
      map[name] = ins.data.id;
    }
  }
  return {
    statuses: (st.data ?? []) as TemplateProject["statuses"],
    types: ty.data ?? [],
    leadId: (pr.data as { lead_id: string | null } | null)?.lead_id ?? null,
    labels: map,
  };
}

/** Copy a built-in or saved template into a project as a new flow (switched off). */
/** A template's flow built for this project (built-in key or a saved template's id), without saving anything. */
export async function templateGraph(db: Db, projectId: string, key: string): Promise<{ name: string; description: string | null; graph: FlowGraph; templateKey: string }> {
  await needManage(db, projectId);
  const builtIn = findTemplate(key);
  if (builtIn) {
    const p = await templateProject(createServiceClient(), projectId, builtIn.labels ?? []);
    return { name: builtIn.name, description: builtIn.description, graph: autoLayout(builtIn.build(p)), templateKey: builtIn.key };
  }
  if (!/^[0-9a-f-]{36}$/.test(key)) throw notFound("Template not found");
  const saved = await db.from("automation_templates").select("id,name,description,graph,source_project_id").eq("id", key).maybeSingle();
  if (saved.error) throw fromDbError(saved.error);
  if (!saved.data) throw notFound("Template not found");
  // Ids from another project won't fit: they're dropped by validation with a clear message.
  return { name: saved.data.name, description: saved.data.description, graph: saved.data.graph as unknown as FlowGraph, templateKey: saved.data.id };
}

export async function useTemplate(db: Db, projectId: string, userId: string, key: string, viaAi: boolean, name?: string) {
  const t = await templateGraph(db, projectId, key);
  return createFlow(db, projectId, userId, { name: name ?? t.name, description: t.description ?? undefined, graph: t.graph, templateKey: t.templateKey, viaAi });
}
