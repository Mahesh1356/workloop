import "server-only";
import type { Json } from "@/lib/db/types";
import {
  BUSY_RUNS_PER_HOUR,
  CHAIN_CEILING,
  TICKETLESS_TRIGGERS,
  graphSchema,
  nextNode,
  triggerOf,
  waitMinutes,
  type FlowGraph,
  type FlowNode,
  type TriggerKind,
  type TriggerSpec,
} from "@/lib/shared/automations/graph";
import { createServiceClient, type Db } from "@/lib/server/supabase";
import { siteBase } from "@/lib/server/notify/send";
import { ActionError, resolvePerson, runAction, type ActEnv } from "./actions";
import { checkGroup } from "./conditions";
import { flowClient, loadProject, loadTicket, renderSmart, type RunContext, type Ticket } from "./context";

/**
 * The automation engine (WL-123 to WL-128).
 *
 *  1. Database triggers write events (automation_events) in the same transaction as the change.
 *  2. flushAutomations() claims events, finds flows turned on in that project whose trigger
 *     matches, and queues one run per flow (loop check first).
 *  3. Runs are claimed and executed step by step. A run that reaches an approval or a wait
 *     is saved as "waiting" with when to look again, and carries on later.
 *
 * It runs after every successful write (route.ts) and from the 2-minute cron tick. A flow
 * never blocks anyone's save: failures retry after 1, 5, 30 minutes and 2 hours.
 */

export type Rule = {
  id: string;
  project_id: string;
  name: string;
  enabled: boolean;
  trigger_kind: string;
  graph: FlowGraph;
  version: number;
  created_by: string | null;
  health: string;
  busy_notified_at: string | null;
  loop_notified_at: string | null;
};
const RULE_COLS = "id,project_id,name,enabled,trigger_kind,graph,version,created_by,health,busy_notified_at,loop_notified_at";

type EventRow = {
  id: string;
  project_id: string;
  item_id: string | null;
  kind: string;
  actor_id: string | null;
  actor_kind: string;
  rule_id: string | null;
  run_id: string | null;
  data: Record<string, unknown>;
};

export type RunRow = {
  id: string;
  rule_id: string;
  project_id: string;
  item_id: string | null;
  graph: FlowGraph;
  trigger: Record<string, unknown>;
  status: string;
  current_node: string | null;
  context: RunContext;
  chain: string[];
  wait_kind: string | null;
  wait_until: string | null;
  attempts: number;
  source: string;
  started_by: string | null;
};

const RETRY_MINUTES = [1, 5, 30, 120];
const MAX_STEPS = 60;

// ------------------------------------------------------------------ matching

/** Which flow triggers an event can start. */
function candidates(e: EventRow): TriggerKind[] {
  const ch = (e.data.changes ?? {}) as Record<string, unknown>;
  switch (e.kind) {
    case "item.created":
      return e.data.form_id ? ["item.created", "form.submitted"] : ["item.created"];
    case "item.updated": {
      const out: TriggerKind[] = ["item.updated"];
      if ("status_id" in ch) out.push("status.changed", "subtasks.done");
      if ("assignee_id" in ch) out.push("item.assigned");
      return out;
    }
    case "item.commented":
      return ["item.commented"];
    case "sprint.started":
    case "sprint.completed":
    case "pr.activity":
      return [e.kind];
    default:
      return [];
  }
}

const FIELD_KEYS: Record<string, string> = {
  status: "status_id", assignee: "assignee_id", sprint: "sprint_id", milestone: "milestone_id", points: "story_points",
  type: "type_id", parent: "parent_id", blocked: "is_blocked", hours: "estimate_hours", description: "description_text",
};

/** Does this event match the trigger's own settings (fields, statuses, people…)? */
async function triggerMatches(svc: Db, t: TriggerSpec, e: EventRow): Promise<boolean> {
  const ch = (e.data.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>;
  switch (t.kind) {
    case "item.updated":
      if (!t.fields?.length) return true;
      return t.fields.some((f) => (FIELD_KEYS[f] ?? f) in ch);
    case "status.changed": {
      const to = ch.status_id?.to as string | undefined;
      if (!to) return false;
      if (t.toStatusIds?.length && !t.toStatusIds.includes(to)) return false;
      if (t.toCategory) {
        const s = await svc.from("statuses").select("category").eq("id", to).maybeSingle();
        if ((s.data as { category: string } | null)?.category !== t.toCategory) return false;
      }
      return true;
    }
    case "item.assigned": {
      const to = ch.assignee_id?.to as string | null | undefined;
      if (to === undefined) return false;
      return !t.assigneeIds?.length || (!!to && t.assigneeIds.includes(to));
    }
    case "form.submitted":
      return !t.formId || e.data.form_id === t.formId;
    case "pr.activity": {
      if (!t.prState || t.prState === "any") return true;
      const s = JSON.stringify(e.data).toLowerCase();
      return s.includes(t.prState);
    }
    default:
      return true;
  }
}

/** The ticket a run works on for this event (subtasks.done runs on the parent). */
async function subjectFor(svc: Db, t: TriggerSpec, e: EventRow): Promise<string | null | false> {
  if (TICKETLESS_TRIGGERS.includes(t.kind)) return null;
  if (t.kind !== "subtasks.done") return e.item_id;
  const to = ((e.data.changes ?? {}) as Record<string, { to?: unknown }>).status_id?.to as string | undefined;
  if (!to || !e.item_id) return false;
  const [st, item] = await Promise.all([
    svc.from("statuses").select("category").eq("id", to).maybeSingle(),
    svc.from("work_items").select("parent_id").eq("id", e.item_id).maybeSingle(),
  ]);
  const parent = (item.data as { parent_id: string | null } | null)?.parent_id;
  if ((st.data as { category: string } | null)?.category !== "done" || !parent) return false;
  const open = await svc.from("work_item_list").select("id", { count: "exact", head: true }).eq("parent_id", parent).is("deleted_at", null).neq("status_category", "done");
  return (open.count ?? 1) === 0 ? parent : false;
}

async function contextFor(svc: Db, e: EventRow, rule: Rule): Promise<RunContext> {
  let userName: string | null = null;
  if (e.actor_id) {
    const p = await svc.from("profiles").select("display_name").eq("user_id", e.actor_id).maybeSingle();
    userName = (p.data as { display_name: string } | null)?.display_name ?? null;
  }
  const ctx: RunContext = {
    flow: { name: rule.name },
    trigger: { kind: e.kind, userId: e.actor_id, userName, actorKind: e.actor_kind, changes: (e.data.changes as Record<string, unknown>) ?? {} },
  };
  if (e.kind === "item.commented") ctx.comment = { text: String(e.data.text ?? "") };
  if (e.kind.startsWith("sprint.")) ctx.sprint = { id: String(e.data.sprint_id), name: String(e.data.name ?? "") };
  return ctx;
}

/**
 * Queue a run, after the loop check: each run carries the chain of flow + ticket pairs
 * that led to it. The same flow on the same ticket twice in one chain is a loop (A → B → A
 * included): that run is blocked, the flow is marked, and admins hear about it.
 */
export async function startRun(
  svc: Db,
  rule: Rule,
  opts: { itemId: string | null; ctx: RunContext; parentChain?: string[]; eventId?: string | null; source: RunRow["source"]; startedBy?: string | null; trigger?: Record<string, unknown> },
): Promise<{ id: string; status: string } | null> {
  const key = `${rule.id}:${opts.itemId ?? "-"}`;
  const chain = [...(opts.parentChain ?? [])];
  const loop = chain.includes(key) || chain.length >= CHAIN_CEILING;
  const row = {
    rule_id: rule.id,
    project_id: rule.project_id,
    item_id: opts.itemId,
    event_id: opts.eventId ?? null,
    rule_version: rule.version,
    graph: rule.graph as unknown as Json,
    trigger: (opts.trigger ?? {}) as Json,
    context: opts.ctx as unknown as Json,
    chain: [...chain, key] as unknown as Json,
    source: opts.source,
    started_by: opts.startedBy ?? null,
    status: loop ? "blocked" : "queued",
    error: loop ? (chain.length >= CHAIN_CEILING ? `Stopped: ${CHAIN_CEILING} flows started each other in one chain` : "Stopped a loop: this flow was about to run again on the same ticket") : null,
    finished_at: loop ? new Date().toISOString() : null,
  };
  const r = await svc.from("automation_runs").insert(row).select("id,status").single();
  if (r.error) throw r.error;
  if (loop) await reportLoop(svc, rule, chain, opts.itemId);
  else if (opts.source !== "dry_run") await checkBusy(svc, rule);
  return r.data;
}

async function chainOf(svc: Db, runId: string | null): Promise<string[]> {
  if (!runId) return [];
  const r = await svc.from("automation_runs").select("chain").eq("id", runId).maybeSingle();
  return ((r.data as { chain: string[] } | null)?.chain ?? []) as string[];
}

async function processEvent(svc: Db, e: EventRow) {
  // A change to a ticket wakes runs that wait for that ticket to match something.
  if (e.item_id) {
    await svc.from("automation_runs").update({ next_attempt_at: new Date().toISOString() }).eq("item_id", e.item_id).eq("status", "waiting").eq("wait_kind", "condition");
  }
  const kinds = candidates(e);
  if (!kinds.length) return;
  const [rules, live] = await Promise.all([
    svc.from("automation_rules").select(RULE_COLS).eq("project_id", e.project_id).eq("enabled", true).in("trigger_kind", kinds),
    liveProject(svc, e.project_id),
  ]);
  if (rules.error) throw rules.error;
  if (!live || !rules.data?.length) return;
  let parentChain: string[] | null = null;
  for (const raw of rules.data as unknown as Rule[]) {
    const t = triggerOf(raw.graph);
    if (!t || !kinds.includes(t.kind)) continue;
    if (!(await triggerMatches(svc, t, e))) continue;
    const subject = await subjectFor(svc, t, e);
    if (subject === false) continue;
    parentChain ??= await chainOf(svc, e.run_id);
    await startRun(svc, raw, { itemId: subject, ctx: await contextFor(svc, e, raw), parentChain, eventId: e.id, source: "event", trigger: { kind: e.kind } });
  }
}

const liveCache = new Map<string, { at: number; live: boolean }>();
async function liveProject(svc: Db, projectId: string): Promise<boolean> {
  const c = liveCache.get(projectId);
  if (c && Date.now() - c.at < 10_000) return c.live;
  const [ws, pr] = await Promise.all([
    svc.from("workspace_settings").select("automations_enabled").eq("id", 1).maybeSingle(),
    svc.from("projects").select("automations_paused,deleted_at,archived_at").eq("id", projectId).maybeSingle(),
  ]);
  const p = pr.data as { automations_paused: boolean; deleted_at: string | null; archived_at: string | null } | null;
  const live = (ws.data as { automations_enabled: boolean } | null)?.automations_enabled !== false && !!p && !p.automations_paused && !p.deleted_at && !p.archived_at;
  liveCache.set(projectId, { at: Date.now(), live });
  return live;
}
export function clearLiveCache() {
  liveCache.clear();
}

// ------------------------------------------------------------------ running

type StepLog = { node_id: string; node_type: string; status: "done" | "skipped" | "failed" | "waiting"; summary: string; error?: string | null; ms: number };

/** What executing a run ended with (dry runs return their steps here too). */
export type RunResult = { status: string; steps: StepLog[]; error?: string | null };

async function timeZoneOf(svc: Db, userId: string | null): Promise<string> {
  if (!userId) return "UTC";
  const r = await svc.from("profiles").select("time_zone").eq("user_id", userId).maybeSingle();
  const tz = (r.data as { time_zone: string } | null)?.time_zone || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/**
 * Runs a claimed run from where it stopped until it ends or waits. Writes a step row for
 * each step and the run's new state. `dry` changes nothing and follows the first path
 * of approvals and waits.
 */
export async function executeRun(svc: Db, run: RunRow, opts: { dry?: boolean } = {}): Promise<RunResult> {
  const dry = !!opts.dry || run.source === "dry_run";
  const steps: StepLog[] = [];
  const ruleR = await svc.from("automation_rules").select(RULE_COLS).eq("id", run.rule_id).maybeSingle();
  const rule = ruleR.data as unknown as Rule | null;
  if (!rule) return { status: "cancelled", steps };
  // A flow switched off stops its waiting runs (runs started by hand or dry runs still finish).
  if (!rule.enabled && run.source !== "manual" && !dry) {
    await finish(svc, run, "cancelled", "The flow was turned off", steps, dry);
    return { status: "cancelled", steps };
  }
  const graph = graphSchema.safeParse(run.graph);
  if (!graph.success) {
    await finish(svc, run, "failed", "The flow's steps can't be read", steps, dry);
    return { status: "failed", steps, error: "The flow's steps can't be read" };
  }
  const g = graph.data;
  const [project, tz, baseUrl] = await Promise.all([loadProject(svc, run.project_id), timeZoneOf(svc, rule.created_by), siteBase()]);
  if (!project) {
    await finish(svc, run, "cancelled", "The project is gone", steps, dry);
    return { status: "cancelled", steps };
  }
  let ticket: Ticket | null = run.item_id ? await loadTicket(svc, run.item_id) : null;
  if (run.item_id && (!ticket || ticket.deleted || ticket.project_id !== project.id)) {
    await finish(svc, run, "cancelled", "The ticket is gone or in the trash", steps, dry);
    return { status: "cancelled", steps };
  }
  const ctx: RunContext = { ...(run.context ?? {}), flow: { name: rule.name } };
  const db = dry ? svc : flowClient(rule.id, run.id);
  const condEnv = () => ({ svc, ticket, ctx, ownerId: rule.created_by, timeZone: tz });

  let node: FlowNode | null;
  let resumed = false;
  if (run.current_node) {
    node = g.nodes.find((n) => n.id === run.current_node) ?? null;
    resumed = true;
  } else {
    const trig = g.nodes.find((n) => n.type === "trigger")!;
    node = nextNode(g, trig.id);
  }

  let approverId: string | null = null;
  for (let i = 0; node && i < MAX_STEPS; i++) {
    const t0 = Date.now();
    const log = (status: StepLog["status"], summary: string, error?: string) =>
      steps.push({ node_id: node!.id, node_type: node!.type === "action" ? `action:${node!.action.kind}` : node!.type, status, summary, error: error ?? null, ms: Date.now() - t0 });
    try {
      switch (node.type) {
        case "trigger":
          node = nextNode(g, node.id);
          break;
        case "end":
          log("done", "End");
          node = null;
          break;
        case "condition": {
          const ok = await checkGroup(node.conditions, condEnv());
          if (!ok) {
            log("skipped", "Conditions not met: the flow stops here");
            await finish(svc, run, "skipped", null, steps, dry, ctx);
            return { status: "skipped", steps };
          }
          log("done", "Conditions met");
          node = nextNode(g, node.id);
          break;
        }
        case "branch": {
          const ok = await checkGroup(node.conditions, condEnv());
          log("done", ok ? "Yes" : "No");
          node = nextNode(g, node.id, ok ? "yes" : "no");
          break;
        }
        case "action": {
          const env: ActEnv = { db, svc, ruleId: rule.id, ruleName: rule.name, project, ticket, ctx, dry, baseUrl, timeZone: tz, approverId };
          const summary = await runAction(node.action, env);
          log("done", summary);
          if (!dry && ticket && ["set_status", "assign", "set_priority", "set_due_date", "set_field", "add_labels", "remove_labels", "move_sprint"].includes(node.action.kind)) {
            ticket = (await loadTicket(svc, ticket.id)) ?? ticket;
          }
          node = nextNode(g, node.id);
          break;
        }
        case "approval": {
          const a = node.approval;
          if (dry) {
            log("done", `Would ask for approval: ${renderSmart(a.question, { ticket, project, ctx, baseUrl, timeZone: tz })}. This dry run follows the Approved path.`);
            ctx.approval = { decision: "approved", note: "", by: "the approver" };
            node = nextNode(g, node.id, "approved");
            break;
          }
          const existing = await svc.from("automation_approvals").select("id,status,note,answered_by,expires_at").eq("run_id", run.id).eq("node_id", node.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
          const ap = existing.data as { id: string; status: string; note: string | null; answered_by: string | null; expires_at: string | null } | null;
          if (!ap || (!resumed && ap.status !== "pending")) {
            const who = resolvePerson(a.approver, { db, svc, ruleId: rule.id, ruleName: rule.name, project, ticket, ctx, dry, baseUrl, timeZone: tz });
            if (!who) throw new ActionError("Nobody to ask for approval (no assignee, reporter or lead)", true);
            const expires = a.timeoutHours ? new Date(Date.now() + a.timeoutHours * 3600_000) : new Date(Date.now() + 30 * 86400_000);
            const question = renderSmart(a.question, { ticket, project, ctx, baseUrl, timeZone: tz }).slice(0, 500);
            const ins = await svc.from("automation_approvals").insert({ run_id: run.id, rule_id: rule.id, project_id: project.id, item_id: ticket?.id ?? null, node_id: node.id, question, assignee_id: who, expires_at: expires.toISOString() }).select("id").single();
            if (ins.error) throw ins.error;
            await svc.from("notifications").insert({ user_id: who, kind: "approval", entity_type: ticket ? "work_item" : "automation_rule", entity_id: ticket?.id ?? rule.id, title: question, actor_id: null, actor_label: "automation", actor_detail: rule.name.slice(0, 120) });
            log("waiting", `Asked for approval: ${question}`);
            await wait(svc, run, node.id, "approval", expires, steps, ctx);
            return { status: "waiting", steps };
          }
          if (ap.status === "pending") {
            if (ap.expires_at && Date.parse(ap.expires_at) <= Date.now()) {
              await svc.from("automation_approvals").update({ status: "expired" }).eq("id", ap.id).eq("status", "pending");
              log("done", "No answer in time: took the Timeout path");
              node = nextNode(g, node.id, "timeout");
              break;
            }
            // Still waiting (woken early): look again at the expiry time.
            await wait(svc, run, node.id, "approval", ap.expires_at ? new Date(ap.expires_at) : new Date(Date.now() + 86400_000), [], ctx);
            return { status: "waiting", steps };
          }
          const by = ap.answered_by ? ((await svc.from("profiles").select("display_name").eq("user_id", ap.answered_by).maybeSingle()).data as { display_name: string } | null)?.display_name ?? "someone" : "someone";
          approverId = ap.answered_by;
          ctx.approval = { decision: ap.status, note: ap.note ?? "", by };
          log("done", `${ap.status === "approved" ? "Approved" : ap.status === "rejected" ? "Rejected" : "No answer"} by ${by}${ap.note ? `: ${ap.note}` : ""}`);
          node = nextNode(g, node.id, ap.status === "approved" ? "approved" : ap.status === "rejected" ? "rejected" : "timeout");
          resumed = false;
          break;
        }
        case "wait": {
          const w = node.wait;
          if (dry) {
            log("done", w.mode === "duration" ? `Would wait ${w.amount} ${w.unit}` : "Would wait until the ticket matches, then carry on");
            node = nextNode(g, node.id);
            break;
          }
          ctx.waits ??= {};
          if (w.mode === "duration") {
            const until = ctx.waits[node.id] ? new Date(ctx.waits[node.id]) : new Date(Date.now() + waitMinutes(w.amount!, w.unit!) * 60_000);
            if (!ctx.waits[node.id]) {
              ctx.waits[node.id] = until.toISOString();
              log("waiting", `Waiting ${w.amount} ${w.unit}`);
            }
            if (until.getTime() > Date.now()) {
              await wait(svc, run, node.id, "time", until, steps, ctx);
              return { status: "waiting", steps };
            }
            delete ctx.waits[node.id];
            log("done", "Waited");
            node = nextNode(g, node.id);
            break;
          }
          // Wait until the ticket matches (checked when it changes, and every hour).
          const started = ctx.waits[node.id] ? new Date(ctx.waits[node.id]) : new Date();
          if (!ctx.waits[node.id]) ctx.waits[node.id] = started.toISOString();
          const timeoutAt = new Date(started.getTime() + (w.timeoutHours ?? 30 * 24) * 3600_000);
          if (await checkGroup(w.conditions!, condEnv())) {
            delete ctx.waits[node.id];
            log("done", "The ticket matched: carrying on");
            node = nextNode(g, node.id);
            break;
          }
          if (timeoutAt.getTime() <= Date.now()) {
            delete ctx.waits[node.id];
            log("done", "Didn't match in time: took the Timeout path");
            node = nextNode(g, node.id, "timeout");
            break;
          }
          if (!resumed || steps.length) log("waiting", "Waiting for the ticket to match");
          await wait(svc, run, node.id, "condition", new Date(Math.min(timeoutAt.getTime(), Date.now() + 3600_000)), steps, ctx);
          return { status: "waiting", steps };
        }
      }
    } catch (e) {
      const err = e instanceof ActionError ? e : null;
      const message = err ? err.message : (e as Error)?.message || "Something went wrong";
      log("failed", `Failed: ${message}`, message);
      if (dry) {
        await finish(svc, run, "failed", message, steps, dry, ctx);
        return { status: "failed", steps, error: message };
      }
      const permanent = !!err?.permanent;
      if (!permanent && run.attempts <= RETRY_MINUTES.length) {
        await saveSteps(svc, run.id, steps);
        const next = new Date(Date.now() + RETRY_MINUTES[Math.min(run.attempts - 1, RETRY_MINUTES.length - 1)] * 60_000);
        await svc.from("automation_runs").update({ status: "queued", current_node: node?.id ?? null, context: ctx as unknown as Json, error: message, next_attempt_at: next.toISOString() }).eq("id", run.id);
        return { status: "queued", steps, error: message };
      }
      await finish(svc, run, "failed", message, steps, dry, ctx);
      await reportFailure(svc, rule, message);
      return { status: "failed", steps, error: message };
    }
    resumed = false;
  }
  await finish(svc, run, "done", null, steps, dry, ctx);
  if (!dry && rule.health === "error") await svc.from("automation_rules").update({ health: "ok", health_detail: null }).eq("id", rule.id).eq("health", "error");
  return { status: "done", steps };
}

async function saveSteps(svc: Db, runId: string, steps: StepLog[]) {
  if (!steps.length) return;
  await svc.from("automation_run_steps").insert(steps.map((s) => ({ run_id: runId, node_id: s.node_id, node_type: s.node_type, status: s.status, summary: s.summary.slice(0, 500), error: s.error?.slice(0, 500) ?? null, ms: s.ms })));
}

async function wait(svc: Db, run: RunRow, nodeId: string, kind: "approval" | "time" | "condition", until: Date, steps: StepLog[], ctx: RunContext) {
  await saveSteps(svc, run.id, steps);
  await svc
    .from("automation_runs")
    .update({ status: "waiting", current_node: nodeId, wait_kind: kind, wait_until: until.toISOString(), next_attempt_at: until.toISOString(), context: ctx as unknown as Json, attempts: 0, error: null })
    .eq("id", run.id);
}

async function finish(svc: Db, run: RunRow, status: string, error: string | null, steps: StepLog[], _dry: boolean, ctx?: RunContext) {
  await saveSteps(svc, run.id, steps);
  await svc
    .from("automation_runs")
    .update({ status, error, current_node: null, wait_kind: null, wait_until: null, finished_at: new Date().toISOString(), ...(ctx ? { context: ctx as unknown as Json } : {}) })
    .eq("id", run.id);
  if (run.source !== "dry_run") await svc.from("automation_rules").update({ last_run_at: new Date().toISOString() }).eq("id", run.rule_id);
}

// ------------------------------------------------------------------ notices to admins

async function noticeAdmins(svc: Db, rule: Rule, kind: string, title: string) {
  const r = await svc.rpc("automation_admins", { p_project: rule.project_id });
  const ids = new Set(((r.data ?? []) as string[]).concat(rule.created_by ? [rule.created_by] : []));
  if (!ids.size) return;
  await svc.from("notifications").insert([...ids].map((u) => ({ user_id: u, kind, entity_type: "automation_rule", entity_id: rule.id, title, actor_id: null, actor_label: "automation", actor_detail: rule.name.slice(0, 120) })));
}

async function reportLoop(svc: Db, rule: Rule, chain: string[], itemId: string | null) {
  const names = new Map<string, string>();
  const ruleIds = [...new Set(chain.map((k) => k.split(":")[0]))];
  if (ruleIds.length) {
    const r = await svc.from("automation_rules").select("id,name").in("id", ruleIds);
    for (const x of r.data ?? []) names.set(x.id, x.name);
  }
  const path = [...chain.map((k) => names.get(k.split(":")[0]) ?? "a deleted flow"), rule.name];
  await svc.from("automation_rules").update({ health: "loop", health_detail: { chain: path, item_id: itemId, at: new Date().toISOString() } as unknown as Json }).eq("id", rule.id);
  const last = rule.loop_notified_at ? Date.parse(rule.loop_notified_at) : 0;
  if (Date.now() - last < 3600_000) return;
  await svc.from("automation_rules").update({ loop_notified_at: new Date().toISOString() }).eq("id", rule.id);
  await noticeAdmins(svc, rule, "automation_loop", `${rule.name}: stopped a loop (${path.slice(-6).join(" → ")})`);
}

async function checkBusy(svc: Db, rule: Rule) {
  const last = rule.busy_notified_at ? Date.parse(rule.busy_notified_at) : 0;
  if (Date.now() - last < 3600_000) return;
  const since = new Date(Date.now() - 3600_000).toISOString();
  const r = await svc.from("automation_runs").select("id", { count: "exact", head: true }).eq("rule_id", rule.id).gte("created_at", since).neq("source", "dry_run");
  if ((r.count ?? 0) <= BUSY_RUNS_PER_HOUR) return;
  rule.busy_notified_at = new Date().toISOString();
  await svc.from("automation_rules").update({ busy_notified_at: rule.busy_notified_at }).eq("id", rule.id);
  await noticeAdmins(svc, rule, "automation_busy", `${rule.name} ran more than ${BUSY_RUNS_PER_HOUR} times in the last hour. It keeps running.`);
}

async function reportFailure(svc: Db, rule: Rule, message: string) {
  const wasOk = rule.health !== "error";
  await svc.from("automation_rules").update({ health: "error", health_detail: { message, at: new Date().toISOString() } as unknown as Json }).eq("id", rule.id);
  if (wasOk) await noticeAdmins(svc, rule, "automation_failed", `${rule.name} failed: ${message}`.slice(0, 300));
}

// ------------------------------------------------------------------ flush and tick

let running: Promise<number> | null = null;

/**
 * Match new events and run what is due. Overlapping calls in one process share a run.
 * Stops after ~20 seconds so a request or cron call never runs long.
 */
export function flushAutomations(): Promise<number> {
  if (running) return running;
  running = (async () => {
    const svc = createServiceClient();
    const t0 = Date.now();
    let done = 0;
    for (let round = 0; round < 10 && Date.now() - t0 < 20_000; round++) {
      const ev = await svc.rpc("automation_claim_events", { p_limit: 50 });
      if (ev.error) throw ev.error;
      for (const e of (ev.data ?? []) as unknown as EventRow[]) {
        try {
          await processEvent(svc, e);
        } catch (err) {
          console.error("[automations] event failed:", err);
        }
        await svc.from("automation_events").update({ status: "done", processed_at: new Date().toISOString() }).eq("id", e.id);
      }
      const runs = await svc.rpc("automation_claim_runs", { p_limit: 20 });
      if (runs.error) throw runs.error;
      for (const r of (runs.data ?? []) as unknown as RunRow[]) {
        try {
          await executeRun(svc, r);
          done++;
        } catch (err) {
          console.error("[automations] run failed:", err);
          await svc.from("automation_runs").update({ status: "failed", error: "Workloop couldn't run this step", finished_at: new Date().toISOString() }).eq("id", r.id);
        }
      }
      if (!(ev.data ?? []).length && !(runs.data ?? []).length) break;
    }
    return done;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Run one queued run now (manual runs): claim it and execute. */
export async function runNow(svc: Db, runId: string, dry = false): Promise<RunResult> {
  const r = await svc.rpc("automation_claim_run", { p_id: runId });
  if (r.error) throw r.error;
  const row = ((r.data ?? []) as unknown as RunRow[])[0];
  if (!row) return { status: "queued", steps: [] };
  return executeRun(svc, row, { dry });
}

export { tick } from "./tick";
