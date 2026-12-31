"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/client/api";
import type { PersonLite } from "@/lib/client/types";
import type { FieldDef } from "@/lib/shared/wql/fields";
import { quoteValue, type ValueSource } from "@/lib/shared/wql/suggest";
import type { ItemFilters, ProjectMeta } from "@/components/items/types";

/** Names the WQL box can suggest, by field. */
export type WqlNames = {
  projects: { key: string; name: string }[];
  statuses: string[];
  types: string[];
  labels: string[];
  components?: string[];
  sprints: string[];
  milestones: string[];
  spaces: string[];
  forms: string[];
  teams: string[];
  custom_fields: string[];
};

/** Names across every project, space and form you can see (for the Advanced search page). */
export function useWqlNames() {
  return useQuery({ queryKey: ["wql", "values"], queryFn: ({ signal }) => get<WqlNames>("/wql/values", signal), staleTime: 60_000 });
}

/** The same names, for one project (from data the list already has). */
export function namesFromMeta(m: ProjectMeta | undefined): WqlNames | undefined {
  if (!m) return undefined;
  return {
    projects: [{ key: m.project.key, name: m.project.name }],
    statuses: m.statuses.map((s) => s.name),
    types: m.types.map((t) => t.name),
    labels: m.labels.map((l) => l.name),
    components: (m.components ?? []).map((c) => c.name),
    sprints: m.sprints.filter((s) => s.state !== "closed").map((s) => s.name),
    milestones: m.milestones.map((x) => x.name),
    spaces: [],
    forms: [],
    teams: [],
    custom_fields: m.custom_fields.map((f) => f.name),
  };
}

/** Turns names and people into suggestions for the field being typed. */
export function useValueSource(names: WqlNames | undefined, people: PersonLite[] | undefined): ValueSource {
  return useMemo(() => {
    const active = (people ?? []).filter((p) => p.display_name);
    return (field: FieldDef) => {
      if (!names) return [];
      switch (field.type) {
        case "project": return names.projects.map((p) => ({ label: p.key, hint: p.name }));
        case "status": return names.statuses.map((label) => ({ label }));
        case "type": return names.types.map((label) => ({ label }));
        case "labels": return names.labels.map((label) => ({ label }));
        case "components": return (names.components ?? []).map((label) => ({ label }));
        case "sprint": return names.sprints.map((label) => ({ label }));
        case "milestone": return names.milestones.map((label) => ({ label }));
        case "space": return names.spaces.map((label) => ({ label }));
        case "form": return names.forms.map((label) => ({ label }));
        case "user": return active.map((p) => ({ label: p.display_name, hint: p.email }));
        default: return [];
      }
    };
  }, [names, people]);
}

/**
 * Basic filters as a WQL query, so switching to WQL keeps what you had picked.
 * Ids become names (quoted when needed); anything unknown is left out.
 */
export function filtersToWql(f: ItemFilters, m: ProjectMeta | undefined, people: PersonLite[] | undefined): string {
  const parts: string[] = [];
  const list = (field: string, vals: string[]) => (vals.length === 1 ? `${field} = ${vals[0]}` : `${field} in (${vals.join(", ")})`);
  const name = <T extends { id: string; name: string }>(rows: T[] | undefined, id: string) => rows?.find((r) => r.id === id)?.name;
  const q = (s: string | undefined) => (s ? quoteValue(s) : null);
  const pick = (vals: (string | null)[]) => vals.filter((v): v is string => !!v);

  if (f.status?.length) {
    const cats = f.status.filter((s) => ["todo", "in_progress", "done"].includes(s)).map((c) => ({ todo: '"To do"', in_progress: '"In progress"', done: "Done" })[c as "todo"]);
    const names = pick(f.status.map((s) => q(name(m?.statuses, s))));
    const ors = [...(names.length ? [list("status", names)] : []), ...(cats.length ? [list("statusCategory", cats)] : [])];
    if (ors.length) parts.push(ors.length > 1 ? `(${ors.join(" OR ")})` : ors[0]);
  }
  if (f.include_done === false) parts.push("statusCategory != Done");
  if (f.assignee?.length) {
    const vals = pick(f.assignee.map((a) => (a === "me" ? "me()" : a === "none" ? null : q(people?.find((p) => p.user_id === a)?.display_name))));
    const ors = [...(vals.length ? [list("assignee", vals)] : []), ...(f.assignee.includes("none") ? ["assignee is EMPTY"] : [])];
    if (ors.length) parts.push(ors.length > 1 ? `(${ors.join(" OR ")})` : ors[0]);
  }
  if (f.label?.length) { const v = pick(f.label.map((l) => q(name(m?.labels, l)))); if (v.length) parts.push(list("labels", v)); }
  if (f.component?.length) {
    const v = pick(f.component.map((c) => (c === "none" ? null : q(name(m?.components, c)))));
    const ors = [...(v.length ? [list("component", v)] : []), ...(f.component.includes("none") ? ["component is EMPTY"] : [])];
    if (ors.length) parts.push(ors.length > 1 ? `(${ors.join(" OR ")})` : ors[0]);
  }
  if (f.priority?.length) parts.push(list("priority", f.priority.map((p) => p[0].toUpperCase() + p.slice(1))));
  if (f.type?.length) { const v = pick(f.type.map((t) => q(name(m?.types, t)))); if (v.length) parts.push(list("type", v)); }
  if (f.sprint?.length) {
    const v = pick(f.sprint.map((s) => (s === "active" ? "openSprints()" : s === "none" ? null : q(name(m?.sprints, s)))));
    const ors = [...(v.length ? [list("sprint", v)] : []), ...(f.sprint.includes("none") ? ["sprint is EMPTY"] : [])];
    if (ors.length) parts.push(ors.length > 1 ? `(${ors.join(" OR ")})` : ors[0]);
  }
  if (f.milestone?.length) {
    const v = pick(f.milestone.map((s) => (s === "none" ? null : q(name(m?.milestones, s)))));
    const ors = [...(v.length ? [list("milestone", v)] : []), ...(f.milestone.includes("none") ? ["milestone is EMPTY"] : [])];
    if (ors.length) parts.push(ors.length > 1 ? `(${ors.join(" OR ")})` : ors[0]);
  }
  if (f.form?.includes("any")) parts.push("form is not EMPTY");
  else if (f.form?.includes("none")) parts.push("form is EMPTY");
  if (f.parent === "none") parts.push("parent is EMPTY");
  if (f.due_after) parts.push(`due >= ${f.due_after}`);
  if (f.due_before) parts.push(`due <= ${f.due_before}`);
  if (f.q?.trim()) parts.push(`text ~ ${quoteValue(f.q.trim())}`);

  const order = ({ updated: "updated", created: "created", priority: "priority", due: "due", number: "key" } as Record<string, string>)[f.sort ?? ""];
  const def = f.sort === "due" ? "ASC" : "DESC";
  const dir = f.dir ? f.dir.toUpperCase() : def;
  return `${parts.join(" AND ")}${order ? `${parts.length ? " " : ""}ORDER BY ${order} ${dir}` : ""}`;
}
