"use client";

import type { ActivityRow, ProjectDetail } from "./hooks";

type Lookup = { statuses: Map<string, string>; people: Map<string, string>; types: Map<string, string>; key: string };

export function makeLookup(project: ProjectDetail | undefined, people: { user_id: string; display_name: string }[]): Lookup {
  return {
    statuses: new Map((project?.statuses ?? []).map((s) => [s.id, s.name])),
    types: new Map((project?.types ?? []).map((t) => [t.id, t.name])),
    people: new Map(people.map((p) => [p.user_id, p.display_name])),
    key: project?.project.key ?? "",
  };
}

const FIELD_LABELS: Record<string, string> = {
  title: "title",
  description: "description",
  priority: "priority",
  story_points: "estimate",
  due_date: "due date",
  start_date: "start date",
  sprint_id: "sprint",
  milestone_id: "milestone",
  parent_id: "parent",
  type_id: "type",
  rank: "rank",
  is_blocked: "blocked flag",
  pr_url: "pull request",
  name: "name",
  icon: "icon",
  color: "color",
  lead_id: "lead",
  default_assignee_id: "default assignee",
  visibility: "visibility",
  method: "method",
  estimate_type: "estimates",
  point_scale: "point scale",
  sprint_days: "sprint length",
  wip_limit: "WIP limit",
  category: "group",
  position: "order",
  hidden: "visibility",
  options: "options",
  target_date: "target date",
  state: "state",
  goal: "goal",
  role: "role",
};

const ENTITY: Record<string, string> = {
  statuses: "status",
  work_item_types: "type",
  labels: "label",
  project_components: "component",
  custom_fields: "field",
  sprints: "sprint",
  milestones: "milestone",
  saved_views: "view",
};

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export type ActivityText = { text: string; itemKey?: string; itemTitle?: string };

/** Human-readable sentence for one activity row (actor name is shown separately). */
export function describeActivity(a: ActivityRow, l: Lookup): ActivityText {
  const after = a.after ?? {};
  const before = a.before ?? {};
  const changed = (a.summary ?? "").split(",").filter(Boolean);
  const itemKey = a.item_number != null ? `${l.key}-${a.item_number}` : undefined;
  const itemTitle = a.item_title ?? str(after.title || before.title) ?? undefined;
  const withItem = (text: string): ActivityText => ({ text, itemKey, itemTitle: itemTitle || undefined });

  switch (a.entity_type) {
    case "work_items": {
      if (a.action === "insert") return withItem("created");
      if (a.action === "trash") return withItem("moved to trash");
      if (a.action === "restore") return withItem("restored");
      if (a.action === "delete") return withItem("deleted");
      if (changed.includes("status_id")) {
        const to = l.statuses.get(str(after.status_id));
        return withItem(to ? `moved to ${to}` : "changed the status of");
      }
      if (changed.includes("assignee_id")) {
        const who = after.assignee_id ? l.people.get(str(after.assignee_id)) : null;
        return withItem(after.assignee_id ? `assigned ${who ?? "someone"} to` : "unassigned");
      }
      if (changed.length === 1 && changed[0] === "rank") return withItem("reordered");
      if (changed.includes("priority")) return withItem(`set priority to ${str(after.priority)} on`);
      if (changed.includes("is_blocked")) return withItem(after.is_blocked ? "flagged as blocked" : "unblocked");
      const fields = changed.map((c) => FIELD_LABELS[c] ?? c.replace(/_id$/, "").replace(/_/g, " ")).slice(0, 3);
      return withItem(`changed ${fields.join(", ") || "details"} on`);
    }
    case "comments":
      return withItem(a.action === "insert" ? "commented on" : a.action === "trash" ? "deleted a comment on" : "edited a comment on");
    case "attachments":
      return withItem(a.action === "insert" ? `attached ${str(after.file_name) || "a file"} to` : "removed an attachment from");
    case "work_item_links":
      return withItem(a.action === "insert" ? "linked" : "unlinked");
    case "projects": {
      if (a.action === "insert") return { text: "created the project" };
      if (a.action === "trash") return { text: "moved the project to trash" };
      if (a.action === "restore") return { text: "restored the project from trash" };
      if (changed.includes("archived_at")) return { text: after.archived_at ? "archived the project" : "unarchived the project" };
      if (changed.includes("key")) return { text: `changed the key from ${str(before.key)} to ${str(after.key)}` };
      if (changed.includes("name")) return { text: `renamed the project to “${str(after.name)}”` };
      const fields = changed.map((c) => FIELD_LABELS[c] ?? c.replace(/_/g, " ")).slice(0, 3);
      return { text: `updated project ${fields.join(", ") || "settings"}` };
    }
    case "project_members": {
      const id = str(after.user_id || before.user_id);
      const who = id ? (l.people.get(id) ?? "someone") : "a team";
      if (a.action === "insert") return { text: `added ${who} as ${str(after.role)}` };
      if (a.action === "delete") return { text: `removed ${who} from the project` };
      return { text: `changed ${who}'s role to ${str(after.role)}` };
    }
    case "sprints": {
      const name = str(after.name || before.name) || "a sprint";
      if (a.action === "insert") return { text: `created ${name}` };
      if (a.action === "delete") return { text: `deleted ${name}` };
      if (changed.includes("state")) return { text: after.state === "active" ? `started ${name}` : after.state === "closed" ? `completed ${name}` : `updated ${name}` };
      return { text: `updated ${name}` };
    }
    default: {
      const noun = ENTITY[a.entity_type] ?? a.entity_type.replace(/_/g, " ");
      const name = str(after.name || before.name);
      const label = name ? `${noun} “${name}”` : `a ${noun}`;
      if (a.action === "insert") return { text: `added ${label}` };
      if (a.action === "delete") return { text: `removed ${label}` };
      if (a.action === "trash") return { text: `deleted ${label}` };
      if (a.action === "restore") return { text: `restored ${label}` };
      if (changed.length === 1 && changed[0] === "position") return { text: `reordered ${noun === "status" ? "statuses" : `${noun}s`}` };
      if (changed.includes("name") && before.name) return { text: `renamed ${noun} “${str(before.name)}” to “${name}”` };
      return { text: `updated ${label}` };
    }
  }
}
