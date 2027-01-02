import "server-only";
import type { Json } from "@/lib/db/types";
import type { ActionSpec, PersonRef } from "@/lib/shared/automations/graph";
import type { Db } from "@/lib/server/supabase";
import { textToTiptap } from "@/lib/shared/tiptap-text";
import { rankBetween } from "@/lib/shared/rank";
import { addDays, dayIn, renderSmart, type Project, type RunContext, type Ticket } from "./context";

/**
 * What each action step does. Every action only touches tickets of the flow's own
 * project, whoever made the flow. In a dry run nothing is written: the step answers
 * what it would do.
 */

export type ActEnv = {
  /** Writes as the flow (flowClient): history shows "Workloop · flow name". */
  db: Db;
  /** Plain service client for reads and for notices. */
  svc: Db;
  ruleId: string;
  ruleName: string;
  project: Project;
  ticket: Ticket | null;
  ctx: RunContext;
  dry: boolean;
  baseUrl: string;
  timeZone: string;
  /** Who answered the last approval (for personRef "approver"). */
  approverId?: string | null;
};

export class ActionError extends Error {
  /** true when retrying can't help (a deleted status, a ticket in another project). */
  constructor(message: string, public permanent = false) {
    super(message);
  }
}

const must = <T>(r: { data: T | null; error: { message?: string } | null }): T => {
  if (r.error) throw new ActionError(r.error.message ?? "The database refused the change");
  return r.data as T;
};

function needTicket(env: ActEnv): Ticket {
  if (!env.ticket) throw new ActionError("This step needs a ticket, and this run has none", true);
  if (env.ticket.project_id !== env.project.id) throw new ActionError("The ticket is in another project", true);
  if (env.ticket.deleted) throw new ActionError("The ticket is in the trash", true);
  return env.ticket;
}

const smart = (text: string, env: ActEnv, format: "text" | "markdown" | "json" = "text") =>
  renderSmart(text, { ticket: env.ticket, project: env.project, ctx: env.ctx, baseUrl: env.baseUrl, timeZone: env.timeZone }, format);

async function nameOf(svc: Db, table: "statuses" | "labels" | "sprints", id: string): Promise<string | null> {
  const r = await svc.from(table).select("name").eq("id", id).maybeSingle();
  return (r.data as { name: string } | null)?.name ?? null;
}

async function personName(svc: Db, id: string | null): Promise<string> {
  if (!id) return "nobody";
  const r = await svc.from("profiles").select("display_name").eq("user_id", id).maybeSingle();
  return (r.data as { display_name: string } | null)?.display_name ?? "someone";
}

/** Resolve a person reference to a user id (or null). */
export function resolvePerson(p: PersonRef, env: ActEnv): string | null {
  switch (p.kind) {
    case "user":
      return p.userId;
    case "assignee":
      return env.ticket?.assignee_id ?? null;
    case "reporter":
      return env.ticket?.reporter_id ?? null;
    case "lead":
      return env.project.lead_id;
    case "trigger_user":
      return env.ctx.trigger?.userId ?? null;
    case "approver":
      return env.approverId ?? null;
  }
}

/** People who can still see the project (a removed person is skipped, not an error). */
async function visiblePeople(svc: Db, projectId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return [];
  const r = await svc.rpc("automation_people_in_project", { p_project: projectId, p_users: unique });
  if (r.error) throw new ActionError(r.error.message);
  return (r.data ?? []) as string[];
}

async function updateTicket(env: ActEnv, t: Ticket, patch: Record<string, unknown>) {
  must(await env.db.from("work_items").update(patch as never).eq("id", t.id).eq("project_id", env.project.id).select("id").maybeSingle());
}

/** Runs one action. Returns a short summary for the run log. */
export async function runAction(a: ActionSpec, env: ActEnv): Promise<string> {
  const { svc, dry } = env;
  switch (a.kind) {
    case "set_status": {
      const t = needTicket(env);
      const st = must(await svc.from("statuses").select("id,name,category,project_id").eq("id", a.statusId).maybeSingle()) as { id: string; name: string; category: string; project_id: string } | null;
      if (!st || st.project_id !== env.project.id) throw new ActionError("The status no longer exists in this project", true);
      if (t.status_id === st.id) return `Already in ${st.name}`;
      if (dry) return `Would move ${t.key} to ${st.name}`;
      await updateTicket(env, t, { status_id: st.id, completed_at: st.category === "done" ? new Date().toISOString() : null });
      t.status_id = st.id;
      t.status_name = st.name;
      t.category = st.category as Ticket["category"];
      return `Moved ${t.key} to ${st.name}`;
    }
    case "assign": {
      const t = needTicket(env);
      let who: string | null = null;
      if (a.mode === "user") who = a.userId ?? null;
      else if (a.mode === "reporter") who = t.reporter_id;
      else if (a.mode === "lead") who = env.project.lead_id;
      else if (a.mode === "trigger_user") who = env.ctx.trigger?.userId ?? null;
      else if (a.mode === "round_robin") {
        const list = a.userIds ?? [];
        if (!list.length) throw new ActionError("No people to take turns", true);
        const i = (env.ctx.rr ?? (await nextTurn(svc, env.ruleId))) % list.length;
        env.ctx.rr = i + 1;
        who = list[i];
      }
      if (a.mode !== "unassign" && !who) return "Nobody to assign (left as it is)";
      if (who) {
        const ok = await visiblePeople(svc, env.project.id, [who]);
        if (!ok.length) throw new ActionError("That person can't see this project any more", true);
      }
      if (t.assignee_id === who) return who ? `Already assigned to ${await personName(svc, who)}` : "Already unassigned";
      const name = who ? await personName(svc, who) : "nobody";
      if (dry) return who ? `Would assign ${t.key} to ${name}` : `Would unassign ${t.key}`;
      // The ticket's own trigger tells the new assignee ("assigned you"), named after this flow.
      await updateTicket(env, t, { assignee_id: who });
      t.assignee_id = who;
      t.assignee_name = who ? name : null;
      return who ? `Assigned ${t.key} to ${name}` : `Unassigned ${t.key}`;
    }
    case "set_priority": {
      const t = needTicket(env);
      if (t.priority === a.priority) return `Priority is already ${a.priority}`;
      if (dry) return `Would set priority to ${a.priority}`;
      await updateTicket(env, t, { priority: a.priority, priority_id: null });
      t.priority = a.priority;
      return `Set priority to ${a.priority}`;
    }
    case "set_due_date": {
      const t = needTicket(env);
      const due = a.mode === "clear" ? null : a.mode === "date" ? a.date! : addDays(dayIn(env.timeZone), a.days ?? 0);
      if (t.due_date === due) return "Due date unchanged";
      if (dry) return due ? `Would set the due date to ${due}` : "Would remove the due date";
      await updateTicket(env, t, { due_date: due });
      t.due_date = due;
      return due ? `Set the due date to ${due}` : "Removed the due date";
    }
    case "set_field": {
      const t = needTicket(env);
      if (a.field.startsWith("custom:")) {
        const fid = a.field.slice(7);
        const f = must(await svc.from("custom_fields").select("id,name,project_id").eq("id", fid).maybeSingle()) as { id: string; name: string; project_id: string } | null;
        if (!f || f.project_id !== env.project.id) throw new ActionError("That field no longer exists in this project", true);
        const value = typeof a.value === "string" ? smart(a.value, env) : a.value;
        if (dry) return `Would set ${f.name}`;
        if (value === null || value === "") must(await env.db.from("custom_field_values").delete().eq("work_item_id", t.id).eq("field_id", fid).select("field_id"));
        else must(await env.db.from("custom_field_values").upsert({ work_item_id: t.id, field_id: fid, value: value as never }, { onConflict: "work_item_id,field_id" }).select("field_id"));
        t.custom[fid] = value;
        return `Set ${f.name}`;
      }
      const col: Record<string, string> = { title: "title", points: "story_points", hours: "estimate_hours", blocked: "is_blocked", start_date: "start_date", type: "type_id", milestone: "milestone_id" };
      let value: unknown = a.value;
      if (a.field === "title") value = smart(String(a.value ?? ""), env).slice(0, 500) || t.title;
      if (a.field === "points" || a.field === "hours") value = value === null || value === "" ? null : Number(value);
      if (a.field === "blocked") value = value === true || value === "true";
      if (dry) return `Would set ${a.field}`;
      await updateTicket(env, t, { [col[a.field]]: value });
      return `Set ${a.field}`;
    }
    case "add_labels":
    case "remove_labels": {
      const t = needTicket(env);
      const labels = must(await svc.from("labels").select("id,name").in("id", a.labelIds).eq("project_id", env.project.id)) as { id: string; name: string }[];
      if (!labels.length) throw new ActionError("Those labels no longer exist in this project", true);
      const names = labels.map((l) => l.name).join(", ");
      if (a.kind === "add_labels") {
        const add = labels.filter((l) => !t.label_ids.includes(l.id));
        if (!add.length) return `Already labelled ${names}`;
        if (dry) return `Would add ${add.map((l) => l.name).join(", ")}`;
        must(await env.db.from("work_item_labels").upsert(add.map((l) => ({ work_item_id: t.id, label_id: l.id })), { onConflict: "work_item_id,label_id", ignoreDuplicates: true }).select("label_id"));
        await updateTicket(env, t, { updated_at: new Date().toISOString() });
        t.label_ids.push(...add.map((l) => l.id));
        return `Added ${add.map((l) => l.name).join(", ")}`;
      }
      const rm = labels.filter((l) => t.label_ids.includes(l.id));
      if (!rm.length) return `Didn't have ${names}`;
      if (dry) return `Would remove ${rm.map((l) => l.name).join(", ")}`;
      must(await env.db.from("work_item_labels").delete().eq("work_item_id", t.id).in("label_id", rm.map((l) => l.id)).select("label_id"));
      await updateTicket(env, t, { updated_at: new Date().toISOString() });
      t.label_ids = t.label_ids.filter((x) => !rm.some((l) => l.id === x));
      return `Removed ${rm.map((l) => l.name).join(", ")}`;
    }
    case "comment": {
      const t = needTicket(env);
      const text = smart(a.text, env).slice(0, 5000);
      if (dry) return `Would comment: ${text.slice(0, 120)}`;
      must(
        await env.db
          .from("comments")
          .insert({ work_item_id: t.id, author_id: null, author_label: "automation", author_detail: env.ruleName.slice(0, 120), automation_rule_id: env.ruleId, body: textToTiptap(text) as never, body_text: text } as never)
          .select("id")
          .single(),
      );
      return `Commented: ${text.slice(0, 120)}`;
    }
    case "create_item": {
      const parent = a.asSubtask ? needTicket(env) : null;
      const [st, ty, last] = await Promise.all([
        a.statusId
          ? svc.from("statuses").select("id").eq("id", a.statusId).eq("project_id", env.project.id).maybeSingle()
          : svc.from("statuses").select("id").eq("project_id", env.project.id).order("position").limit(1).maybeSingle(),
        a.typeId
          ? svc.from("work_item_types").select("id").eq("id", a.typeId).eq("project_id", env.project.id).maybeSingle()
          : svc.from("work_item_types").select("id").eq("project_id", env.project.id).order("position").limit(1).maybeSingle(),
        svc.from("work_items").select("rank").eq("project_id", env.project.id).order("rank", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!st.data || !ty.data) throw new ActionError("The status or ticket type no longer exists in this project", true);
      const title = smart(a.title, env).slice(0, 500) || "New ticket";
      const assignee = a.assignee ? resolvePerson(a.assignee, env) : null;
      if (dry) return `Would create ${parent ? "a sub-task" : "a ticket"}: ${title}`;
      const desc = a.description ? smart(a.description, env) : "";
      const w = must(
        await svc.rpc("automation_create_item", {
          p: {
            project_id: env.project.id,
            title,
            status_id: (st.data as { id: string }).id,
            type_id: (ty.data as { id: string }).id,
            priority: a.priority ?? "none",
            assignee_id: assignee ? ((await visiblePeople(svc, env.project.id, [assignee]))[0] ?? null) : null,
            reporter_id: env.ticket?.reporter_id ?? null,
            parent_id: parent?.id ?? null,
            description: desc ? textToTiptap(desc) : null,
            description_text: desc || null,
            rank: rankBetween((last.data as { rank: string } | null)?.rank ?? null, null),
          } as unknown as Json,
        }),
      ) as unknown as { number: number };
      return `Created ${env.project.key}-${w.number}: ${title}`;
    }
    case "move_sprint": {
      const t = needTicket(env);
      let sprintId: string | null = null;
      if (a.mode === "sprint") sprintId = a.sprintId ?? null;
      else if (a.mode === "active" || a.mode === "next") {
        const r = await svc.from("sprints").select("id,name").eq("project_id", env.project.id).eq("state", a.mode === "active" ? "active" : "planned").order("start_at", { ascending: true, nullsFirst: false }).order("created_at").limit(1).maybeSingle();
        sprintId = (r.data as { id: string } | null)?.id ?? null;
        if (!sprintId) return a.mode === "active" ? "No sprint is running (left as it is)" : "No planned sprint (left as it is)";
      }
      if (sprintId) {
        const ok = must(await svc.from("sprints").select("id,project_id,state").eq("id", sprintId).maybeSingle()) as { project_id: string; state: string } | null;
        if (!ok || ok.project_id !== env.project.id) throw new ActionError("That sprint no longer exists in this project", true);
      }
      if (t.sprint_id === sprintId) return "Already there";
      const name = sprintId ? await nameOf(svc, "sprints", sprintId) : "the backlog";
      if (dry) return `Would move ${t.key} to ${name}`;
      await updateTicket(env, t, { sprint_id: sprintId });
      t.sprint_id = sprintId;
      return `Moved ${t.key} to ${name}`;
    }
    case "move_unfinished": {
      const sid = env.ctx.sprint?.id;
      if (!sid) throw new ActionError("This step needs the Sprint completed trigger", true);
      const next = await svc.from("sprints").select("id,name").eq("project_id", env.project.id).eq("state", "planned").order("start_at", { ascending: true, nullsFirst: false }).order("created_at").limit(1).maybeSingle();
      const to = (next.data as { id: string; name: string } | null) ?? null;
      const items = must(await svc.from("work_item_list").select("id").eq("sprint_id", sid).neq("status_category", "done").is("deleted_at", null)) as { id: string }[];
      if (!items.length) return "No unfinished tickets";
      if (dry) return `Would move ${items.length} unfinished tickets to ${to?.name ?? "the backlog"}`;
      must(await env.db.from("work_items").update({ sprint_id: to?.id ?? null }).in("id", items.map((i) => i.id)).eq("project_id", env.project.id).select("id"));
      return `Moved ${items.length} unfinished tickets to ${to?.name ?? "the backlog"}`;
    }
    case "add_watchers": {
      const t = needTicket(env);
      const ids = await visiblePeople(svc, env.project.id, a.people.map((p) => resolvePerson(p, env)).filter(Boolean) as string[]);
      if (!ids.length) return "Nobody to add";
      if (dry) return `Would add ${ids.length} watcher${ids.length === 1 ? "" : "s"}`;
      must(await svc.from("watchers").upsert(ids.map((u) => ({ work_item_id: t.id, user_id: u })), { onConflict: "work_item_id,user_id", ignoreDuplicates: true }).select("user_id"));
      return `Added ${ids.length} watcher${ids.length === 1 ? "" : "s"}`;
    }
    case "notify": {
      const ids = await visiblePeople(svc, env.project.id, a.people.map((p) => resolvePerson(p, env)).filter(Boolean) as string[]);
      const message = smart(a.message, env).slice(0, 1000);
      if (!ids.length) return "Nobody to notify";
      if (dry) return `Would notify ${ids.length} ${ids.length === 1 ? "person" : "people"}: ${message.slice(0, 100)}`;
      const now = new Date().toISOString();
      must(
        await svc
          .from("notifications")
          .insert(
            ids.map((u) => ({
              user_id: u,
              kind: "automation_message",
              entity_type: env.ticket ? "work_item" : "automation_rule",
              entity_id: env.ticket?.id ?? env.ruleId,
              title: message,
              actor_id: null,
              // Signed "Workloop · flow name", like the flow's other notices.
              actor_label: "automation",
              actor_detail: env.ruleName.slice(0, 120),
              ...(a.email ? {} : { emailed_at: now }),
            })) as never,
          )
          .select("id"),
      );
      return `Notified ${ids.length} ${ids.length === 1 ? "person" : "people"}`;
    }
    case "post_channel": {
      const ch = must(await svc.from("notification_channels").select("id,kind,project_id,enabled,name").eq("id", a.channelId).maybeSingle()) as { id: string; kind: string; project_id: string | null; enabled: boolean; name: string } | null;
      if (!ch || ch.project_id !== env.project.id) throw new ActionError("That channel no longer exists in this project", true);
      const message = smart(a.message, env, ch.kind === "slack" || ch.kind === "google_chat" || ch.kind === "discord" ? "text" : "text").slice(0, 2000);
      if (dry) return `Would post to ${ch.name}: ${message.slice(0, 100)}`;
      const t = env.ticket;
      const payload = {
        event: "automation.message",
        actor: "Workloop",
        at: new Date().toISOString(),
        project: { key: env.project.key, name: env.project.name },
        ...(t ? { ticket: { key: t.key, title: t.title, status: t.status_name, assignee: t.assignee_name, priority: t.priority, path: `/p/${t.project_key}/items/${t.number}` } } : {}),
        message,
        flow: { id: env.ruleId, name: env.ruleName },
      };
      // Queued like other notices, so it retries and shows in the channel's delivery log.
      must(await svc.from("notification_outbox").insert({ channel_id: ch.id, event: "automation.message", payload: payload as never }).select("id"));
      return `Posted to ${ch.name}`;
    }
    case "webhook": {
      const t = env.ticket;
      const standard = {
        event: "automation.webhook",
        flow: { id: env.ruleId, name: env.ruleName },
        project: { key: env.project.key, name: env.project.name },
        ticket: t
          ? { id: t.id, key: t.key, title: t.title, status: t.status_name, status_category: t.category, priority: t.priority, assignee: t.assignee_name, due_date: t.due_date, labels: t.label_names, url: new URL(`/p/${t.project_key}/items/${t.number}`, env.baseUrl).toString() }
          : null,
        trigger: env.ctx.trigger ? { kind: env.ctx.trigger.kind, by: env.ctx.trigger.userName ?? null } : null,
        sent_at: new Date().toISOString(),
        version: 1,
      };
      let body: string;
      if (a.body?.trim()) {
        body = smart(a.body, env, "json");
        try {
          JSON.parse(body);
        } catch {
          throw new ActionError("The webhook body isn't valid JSON after filling in the smart values", true);
        }
      } else body = JSON.stringify(standard);
      if (dry) return `Would call ${new URL(a.url).host}`;
      const { postWebhook, SendError } = await import("@/lib/server/notify/send");
      try {
        const status = await postWebhook(a.url, body, { "X-Workloop-Flow": env.ruleId });
        return `Called ${new URL(a.url).host} (${status})`;
      } catch (e) {
        if (e instanceof SendError) throw new ActionError(e.message, e.permanent);
        throw e;
      }
    }
  }
}

/** Round robin: the flow's turn counter, taken and moved on in one step. */
async function nextTurn(svc: Db, ruleId: string): Promise<number> {
  const r = await svc.rpc("automation_next_turn", { p_rule: ruleId });
  if (r.error) throw new ActionError(r.error.message);
  return Number(r.data ?? 0);
}
