"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, CircleDashed, ClipboardList, Columns3, Component, Filter, Layers, ListFilter, Milestone as MilestoneIcon, Search, SignalHigh, Tag, UserRound, X, Zap, Shapes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRIORITY_META, PriorityIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { usePeople } from "@/lib/client/hooks";
import { addDays, todayUtc } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { LabelDot } from "./pickers";
import { useProjectForms } from "@/components/forms/hooks";
import type { TicketCsvColumn } from "@/lib/shared/tickets-csv";
import type { ItemFilters, Priority, ProjectMeta } from "./types";

export type GroupBy = "none" | "status" | "assignee" | "priority";

export type ColumnId = TicketCsvColumn;
export const ALL_COLUMNS: { id: ColumnId; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "assignee", label: "Assignee" },
  { id: "reporter", label: "Reporter" },
  { id: "labels", label: "Labels" },
  { id: "components", label: "Components" },
  { id: "points", label: "Estimate" },
  { id: "sprint", label: "Sprint" },
  { id: "milestone", label: "Milestone" },
  { id: "due", label: "Due date" },
  { id: "subtasks", label: "Sub-tasks" },
  { id: "created", label: "Created" },
  { id: "updated", label: "Updated" },
];
export const DEFAULT_COLUMNS: ColumnId[] = ["status", "priority", "assignee", "reporter", "labels", "points", "due"];

type ListDim = "status" | "assignee" | "priority" | "label" | "component" | "type" | "sprint" | "milestone" | "form";
const PRIORITIES: Priority[] = ["urgent", "high", "medium", "low", "none"];

type DueKey = "overdue" | "today" | "week";
function dueRange(k: DueKey): Pick<ItemFilters, "due_before" | "due_after"> {
  const t = todayUtc();
  if (k === "overdue") return { due_before: addDays(t, -1), due_after: undefined };
  if (k === "today") return { due_before: t, due_after: t };
  return { due_after: t, due_before: addDays(t, 7) };
}
function dueKey(f: ItemFilters): DueKey | null {
  const t = todayUtc();
  if (f.due_before === addDays(t, -1) && !f.due_after) return "overdue";
  if (f.due_before === t && f.due_after === t) return "today";
  if (f.due_after === t && f.due_before === addDays(t, 7)) return "week";
  return f.due_before || f.due_after ? "week" : null;
}
const DUE_LABEL: Record<DueKey, string> = { overdue: "Overdue", today: "Due today", week: "Due in 7 days" };

type Opt = { value: string; label: string; icon?: ReactNode };

function useDimOptions(meta: ProjectMeta | undefined) {
  const { data: people } = usePeople();
  const { data: forms } = useProjectForms(meta?.project.key);
  const opts: Record<ListDim, { label: string; icon: ReactNode; options: Opt[] }> = {
    status: {
      label: "Status",
      icon: <CircleDashed />,
      options: (meta?.statuses ?? []).map((s) => ({ value: s.id, label: s.name, icon: <StatusIcon category={s.category} color={s.color} /> })),
    },
    assignee: {
      label: "Assignee",
      icon: <UserRound />,
      options: [
        { value: "me", label: "Me", icon: <UserRound /> },
        { value: "none", label: "No assignee", icon: <UserRound className="opacity-50" /> },
        ...(people ?? []).map((p) => ({ value: p.user_id, label: p.display_name, icon: <UserAvatar user={p} size="xs" /> })),
      ],
    },
    priority: { label: "Priority", icon: <SignalHigh />, options: PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label, icon: <PriorityIcon priority={p} /> })) },
    label: { label: "Label", icon: <Tag />, options: (meta?.labels ?? []).map((l) => ({ value: l.id, label: l.name, icon: <LabelDot color={l.color} className="mx-1" /> })) },
    component: {
      label: "Component",
      icon: <Component />,
      // Nothing to pick until the project has components.
      options: meta?.components?.length
        ? [{ value: "none", label: "No component", icon: <Component className="opacity-50" /> }, ...meta.components.map((c) => ({ value: c.id, label: c.name, icon: <Component /> }))]
        : [],
    },
    type: { label: "Type", icon: <Shapes />, options: (meta?.types ?? []).map((t) => ({ value: t.id, label: t.name, icon: <TypeIcon icon={t.icon} color={t.color} /> })) },
    sprint: {
      label: "Sprint",
      icon: <Zap />,
      options: [
        { value: "active", label: "Active sprint", icon: <Zap className="text-(--tone-yellow)" /> },
        { value: "none", label: "No sprint (backlog)", icon: <Zap className="opacity-50" /> },
        ...(meta?.sprints ?? []).filter((s) => s.state !== "closed").map((s) => ({ value: s.id, label: s.name, icon: <Zap /> })),
      ],
    },
    milestone: {
      label: "Milestone",
      icon: <MilestoneIcon />,
      options: [{ value: "none", label: "No milestone", icon: <MilestoneIcon className="opacity-50" /> }, ...(meta?.milestones ?? []).map((m) => ({ value: m.id, label: m.name, icon: <MilestoneIcon /> }))],
    },
    form: {
      label: "Form",
      icon: <ClipboardList />,
      options: [
        { value: "any", label: "From any form", icon: <ClipboardList /> },
        { value: "none", label: "Not from a form", icon: <ClipboardList className="opacity-50" /> },
        ...(forms ?? []).map((f) => ({ value: f.id, label: `${f.title} (${f.tickets})`, icon: <ClipboardList /> })),
      ],
    },
  };
  return opts;
}

const DIMS: ListDim[] = ["status", "assignee", "priority", "label", "component", "type", "sprint", "milestone", "form"];

export function countFilters(f: ItemFilters) {
  return DIMS.reduce((n, d) => n + ((f[d] as string[] | undefined)?.length ? 1 : 0), 0) + (f.due_before || f.due_after ? 1 : 0);
}

export function FiltersBar({
  meta,
  filters,
  onChange,
  groupBy,
  onGroupBy,
  columns,
  onColumns,
  scrum,
  right,
  left,
  display,
}: {
  meta: ProjectMeta | undefined;
  filters: ItemFilters;
  onChange: (f: ItemFilters) => void;
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  columns: ColumnId[];
  onColumns: (c: ColumnId[]) => void;
  scrum: boolean;
  right?: ReactNode;
  /** Shown first in the row (the Basic / WQL switch). */
  left?: ReactNode;
  /** Replaces the list's Display menu (the Timeline has its own). */
  display?: ReactNode;
}) {
  const dims = useDimOptions(meta);
  const [q, setQ] = useState(filters.q ?? "");
  const [prevQ, setPrevQ] = useState(filters.q);
  if (prevQ !== filters.q) {
    setPrevQ(filters.q);
    setQ(filters.q ?? "");
  }
  useEffect(() => {
    if ((filters.q ?? "") === q) return;
    const t = setTimeout(() => onChange({ ...filters, q: q || undefined }), 250);
    return () => clearTimeout(t);
  }, [q, filters, onChange]);

  const toggle = (d: ListDim, v: string) => {
    const cur = new Set((filters[d] as string[] | undefined) ?? []);
    if (cur.has(v)) cur.delete(v);
    else cur.add(v);
    onChange({ ...filters, [d]: cur.size ? [...cur] : undefined });
  };
  const active = DIMS.filter((d) => (filters[d] as string[] | undefined)?.length && (d !== "sprint" || scrum));
  const due = dueKey(filters);
  const n = countFilters(filters);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {left}
        <div className="relative min-w-0 basis-full sm:max-w-72 sm:flex-1 sm:basis-auto">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tickets…"
            aria-label="Search tickets"
            className="h-8 w-full rounded-md border bg-background pr-7 pl-8 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
          />
          {q ? (
            <button type="button" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Clear search">
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className={cn("h-8", n && "border-primary/40 text-primary")}>
              <ListFilter /> Filter{n ? <span className="rounded bg-primary/10 px-1 text-xs tabular-nums">{n}</span> : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {DIMS.filter((d) => d !== "sprint" || scrum).map((d) => (
              <DropdownMenuSub key={d}>
                <DropdownMenuSubTrigger className="gap-2 [&_svg:not([class*='size-'])]:size-4 [&_svg]:text-muted-foreground">
                  {dims[d].icon}
                  {dims[d].label}
                  {(filters[d] as string[] | undefined)?.length ? <span className="ml-auto text-xs text-primary tabular-nums">{(filters[d] as string[]).length}</span> : null}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-80 w-56 overflow-y-auto">
                  {dims[d].options.length === 0 ? <div className="px-2 py-1.5 text-sm text-muted-foreground">Nothing to filter by yet</div> : null}
                  {dims[d].options.map((o) => (
                    <DropdownMenuCheckboxItem
                      key={o.value}
                      checked={((filters[d] as string[] | undefined) ?? []).includes(o.value)}
                      onCheckedChange={() => toggle(d, o.value)}
                      onSelect={(e) => e.preventDefault()}
                      className="gap-2"
                    >
                      {o.icon}
                      <span className="truncate">{o.label}</span>
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ))}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="gap-2 [&_svg:not([class*='size-'])]:size-4 [&_svg]:text-muted-foreground">
                <CalendarDays /> Due date
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-48">
                {(Object.keys(DUE_LABEL) as DueKey[]).map((k) => (
                  <DropdownMenuCheckboxItem
                    key={k}
                    checked={due === k}
                    onCheckedChange={(c) => onChange({ ...filters, ...(c ? dueRange(k) : { due_before: undefined, due_after: undefined }) })}
                  >
                    {DUE_LABEL[k]}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {n ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={false} onCheckedChange={() => onChange({ q: filters.q, include_done: filters.include_done, sort: filters.sort, dir: filters.dir })}>
                  Clear all filters
                </DropdownMenuCheckboxItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {display ?? <DisplayMenu filters={filters} onChange={onChange} groupBy={groupBy} onGroupBy={onGroupBy} columns={columns} onColumns={onColumns} scrum={scrum} />}
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">{right}</div>
      </div>
      {active.length || due ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {active.map((d) => {
            const vals = (filters[d] as string[]) ?? [];
            const names = vals.map((v) => dims[d].options.find((o) => o.value === v)?.label ?? "Unknown");
            return (
              <span key={d} className="inline-flex h-7 items-center gap-1 rounded-md border bg-muted/40 pr-1 pl-2 text-xs">
                <span className="text-muted-foreground">{dims[d].label}</span>
                <span className="text-muted-foreground/60">is</span>
                <span className="max-w-48 truncate font-medium">{names.join(", ")}</span>
                <button type="button" aria-label={`Remove ${dims[d].label} filter`} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => onChange({ ...filters, [d]: undefined })}>
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
          {due ? (
            <span className="inline-flex h-7 items-center gap-1 rounded-md border bg-muted/40 pr-1 pl-2 text-xs">
              <span className="font-medium">{DUE_LABEL[due]}</span>
              <button type="button" aria-label="Remove due date filter" className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => onChange({ ...filters, due_before: undefined, due_after: undefined })}>
                <X className="size-3" />
              </button>
            </span>
          ) : null}
          <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => onChange({ q: filters.q, include_done: filters.include_done, sort: filters.sort, dir: filters.dir })}>
            Clear
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DisplayMenu({
  filters,
  onChange,
  groupBy,
  onGroupBy,
  columns,
  onColumns,
  scrum,
}: {
  filters: ItemFilters;
  onChange: (f: ItemFilters) => void;
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  columns: ColumnId[];
  onColumns: (c: ColumnId[]) => void;
  scrum: boolean;
}) {
  const cols = ALL_COLUMNS.filter((c) => c.id !== "sprint" || scrum);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8" aria-label="Display">
          <Columns3 /> <span className="hidden sm:inline">Display</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-4 p-3">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Layers className="size-4" /> Group by
          </span>
          <Select value={groupBy} onValueChange={(v) => onGroupBy(v as GroupBy)}>
            <SelectTrigger size="sm" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No grouping</SelectItem>
              <SelectItem value="status">Status</SelectItem>
              <SelectItem value="assignee">Assignee</SelectItem>
              <SelectItem value="priority">Priority</SelectItem>
            </SelectContent>
          </Select>
          <span className="flex items-center gap-2 text-muted-foreground">
            <Filter className="size-4" /> Order by
          </span>
          <Select
            value={`${filters.sort ?? "rank"}:${filters.dir ?? ""}`}
            onValueChange={(v) => {
              const [sort, dir] = v.split(":") as [ItemFilters["sort"], string];
              onChange({ ...filters, sort, dir: (dir || undefined) as ItemFilters["dir"] });
            }}
          >
            <SelectTrigger size="sm" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rank:">Manual</SelectItem>
              <SelectItem value="priority:">Priority</SelectItem>
              <SelectItem value="due:">Due date</SelectItem>
              <SelectItem value="updated:">Last updated</SelectItem>
              <SelectItem value="created:">Newest</SelectItem>
              <SelectItem value="created:asc">Oldest</SelectItem>
              <SelectItem value="number:">Ticket number</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          <span>Show completed tickets</span>
          <Switch checked={filters.include_done !== false} onCheckedChange={(c) => onChange({ ...filters, include_done: c ? undefined : false })} />
        </label>
        <div>
          <div className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Columns</div>
          <div className="flex flex-wrap gap-1.5">
            {cols.map((c) => {
              const on = columns.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onColumns(on ? columns.filter((x) => x !== c.id) : ALL_COLUMNS.map((x) => x.id).filter((x) => x === c.id || columns.includes(x)))}
                  className={cn(
                    "h-7 rounded-md border px-2 text-xs transition-colors",
                    on ? "border-primary/30 bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

