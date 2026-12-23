"use client";

import { Chip, ItemKey } from "@/components/common/chips";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createColumnHelper,
  rowSelectionFeature,
  columnVisibilityFeature,
  tableFeatures,
  useTable,
  type RowSelectionState,
  type ColumnVisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Bookmark, ChevronDown, ChevronRight, ListTodo, Plus, SearchX, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DynamicIcon, PRIORITY_META, PriorityIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { useMe, usePeople } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { ALL_COLUMNS, DEFAULT_COLUMNS, FiltersBar, countFilters, type ColumnId, type GroupBy } from "./filters-bar";
import { useBulkUpdate, useItems, usePendingItemFields, useProjectMeta, useSavedViewMutations, useSavedViews, useUpdateItem } from "./hooks";
import { useItemSheet } from "./item-sheet";
import { AssigneePicker, DatePicker, LabelsPicker, MilestonePicker, Picker, PointsPicker, PriorityPicker, PropButton, SprintPicker, StatusPicker, personName } from "./pickers";
import type { ItemFilters, ItemRow, ProjectMeta, SavedView } from "./types";
import { fxRef } from "@/components/feedback/celebrate";

const features = tableFeatures({ rowSelectionFeature, columnVisibilityFeature });
const col = createColumnHelper<typeof features, ItemRow>();

type Prefs = { filters: ItemFilters; groupBy: GroupBy; columns: ColumnId[]; viewId?: string | null };
const prefsKey = (k: string) => `workloop:list:${k}`;
function loadPrefs(k: string): Prefs {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) return { groupBy: "none", columns: DEFAULT_COLUMNS, filters: {}, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { filters: {}, groupBy: "none", columns: DEFAULT_COLUMNS };
}

const SORTABLE: Partial<Record<string, NonNullable<ItemFilters["sort"]>>> = { ticket: "number", priority: "priority", due: "due", created: "created", updated: "updated" };

/** Project list view: filters, saved views, sortable columns, inline edits and bulk actions. */
export function ItemListView({ projectKey }: { projectKey: string }) {
  const meta = useProjectMeta(projectKey);
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(projectKey));
  useEffect(() => {
    try {
      localStorage.setItem(prefsKey(projectKey), JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs, projectKey]);
  const { filters, groupBy, columns } = prefs;
  const setFilters = useCallback((f: ItemFilters) => setPrefs((p) => ({ ...p, filters: f })), []);
  const [limit, setLimit] = useState(500);
  const list = useItems(projectKey, { ...filters, limit });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const canEdit = meta.data?.project.my_role === "admin" || meta.data?.project.my_role === "member";
  const scrum = meta.data?.project.method !== "kanban";
  const [selection, setSelection] = useState<RowSelectionState>({});
  const selectedIds = Object.keys(selection).filter((id) => selection[id] && items.some((i) => i.id === id));

  const estimateType = meta.data?.project.estimate_type;
  const visibility: ColumnVisibilityState = useMemo(
    () => Object.fromEntries(ALL_COLUMNS.map((c) => [c.id, columns.includes(c.id) && (c.id !== "sprint" || scrum) && (c.id !== "points" || estimateType !== "none")])),
    [columns, scrum, estimateType],
  );

  const sheet = useItemSheet();
  const update = useUpdateItem();
  const pendingMap = usePendingItemFields();
  const { data: people } = usePeople();
  const m = meta.data;

  const cols = useMemo(
    () => [
      col.display({
        id: "ticket",
        // The select-all box is drawn next to (not inside) the sort button, in the table header.
        header: () => <span>Ticket</span>,
        cell: ({ row }) => {
          const it = row.original;
          const type = m?.types.find((t) => t.id === it.type_id);
          return (
            <div className="flex min-w-0 items-center gap-2 md:gap-3">
              {canEdit ? <Checkbox aria-label={`Select ${it.key}`} checked={row.getIsSelected()} onCheckedChange={(c) => row.toggleSelected(!!c)} onClick={(e) => e.stopPropagation()} /> : null}
              <DynamicIcon name={type?.icon} color={type?.color} className="size-3.5" />
              <ItemKey className="md:w-14">{it.key}</ItemKey>
              <span data-fx-title className={cn("truncate font-medium", it.status_category === "done" && "text-muted-foreground")}>{it.title}</span>
              {it.is_blocked ? <Chip tone="danger">Blocked</Chip> : null}
            </div>
          );
        },
      }),
      col.display({
        id: "status",
        header: "Status",
        cell: ({ row }) => <PF id={row.original.id} f="status_id">{(p) => <StatusPicker meta={m} value={row.original.status_id} variant="cell" pending={p} disabled={!canEdit} onChange={(status_id) => update.mutate({ item: row.original, patch: { status_id } })} />}</PF>,
      }),
      col.display({
        id: "priority",
        header: "Priority",
        cell: ({ row }) => <PF id={row.original.id} f="priority">{(p) => <PriorityPicker value={row.original.priority} variant="cell" pending={p} disabled={!canEdit} onChange={(priority) => update.mutate({ item: row.original, patch: { priority } })} />}</PF>,
      }),
      col.display({
        id: "assignee",
        header: "Assignee",
        cell: ({ row }) => <PF id={row.original.id} f="assignee_id">{(p) => <AssigneePicker value={row.original.assignee_id} variant="cell" pending={p} disabled={!canEdit} onChange={(assignee_id) => update.mutate({ item: row.original, patch: { assignee_id } })} />}</PF>,
      }),
      col.display({
        id: "labels",
        header: "Labels",
        cell: ({ row }) => (
          <PF id={row.original.id} f="label_ids">{(p) => <LabelsPicker meta={m} projectKey={projectKey} value={row.original.label_ids} variant="cell" pending={p} disabled={!canEdit} onChange={(label_ids) => update.mutate({ item: row.original, patch: { label_ids } })} />}</PF>
        ),
      }),
      col.display({
        id: "points",
        header: "Estimate",
        cell: ({ row }) => <PF id={row.original.id} f="story_points">{(p) => <PointsPicker meta={m} value={row.original.story_points} variant="cell" pending={p} disabled={!canEdit} onChange={(story_points) => update.mutate({ item: row.original, patch: { story_points } })} />}</PF>,
      }),
      col.display({
        id: "sprint",
        header: "Sprint",
        cell: ({ row }) => <PF id={row.original.id} f="sprint_id">{(p) => <SprintPicker meta={m} value={row.original.sprint_id} variant="cell" pending={p} disabled={!canEdit} onChange={(sprint_id) => update.mutate({ item: row.original, patch: { sprint_id } })} />}</PF>,
      }),
      col.display({
        id: "milestone",
        header: "Milestone",
        cell: ({ row }) => <PF id={row.original.id} f="milestone_id">{(p) => <MilestonePicker meta={m} value={row.original.milestone_id} variant="cell" pending={p} disabled={!canEdit} onChange={(milestone_id) => update.mutate({ item: row.original, patch: { milestone_id } })} />}</PF>,
      }),
      col.display({
        id: "due",
        header: "Due date",
        cell: ({ row }) => (
          <PF id={row.original.id} f="due_date">{(p) => <DatePicker value={row.original.due_date} done={row.original.status_category === "done"} variant="cell" pending={p} disabled={!canEdit} onChange={(due_date) => update.mutate({ item: row.original, patch: { due_date } })} />}</PF>
        ),
      }),
      col.display({
        id: "subtasks",
        header: "Sub-tasks",
        cell: ({ row }) =>
          row.original.children ? (
            <span className="flex items-center gap-2 px-1.5 text-xs text-muted-foreground tabular-nums">
              <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(row.original.children_done / row.original.children) * 100}%` }} />
              </span>
              {row.original.children_done}/{row.original.children}
            </span>
          ) : (
            <span className="px-1.5 text-muted-foreground/50">–</span>
          ),
      }),
      col.display({ id: "created", header: "Created", cell: ({ row }) => <span className="px-1.5 text-xs text-muted-foreground">{relativeTime(row.original.created_at)}</span> }),
      col.display({ id: "updated", header: "Updated", cell: ({ row }) => <span className="px-1.5 text-xs text-muted-foreground">{relativeTime(row.original.updated_at)}</span> }),
    ],
    [m, canEdit, projectKey, update],
  );

  const table = useTable({
    features,
    columns: cols,
    data: items,
    getRowId: (r) => r.id,
    state: { rowSelection: selection, columnVisibility: visibility },
    onRowSelectionChange: (u) => setSelection((s) => (typeof u === "function" ? u(s) : u)),
    enableRowSelection: canEdit,
  });

  const rows = table.getRowModel().rows;
  const groups = useMemo(() => groupRows(rows.map((r) => r.original), groupBy, m, people), [rows, groupBy, m, people]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const rowById = new Map(rows.map((r) => [r.original.id, r]));
  const leafHeaders = table.getHeaderGroups()[0]?.headers ?? [];
  const create = useCreateDialogs();

  const sortBy = (id: string) => {
    const s = SORTABLE[id];
    if (!s) return;
    if (filters.sort === s) {
      if (!filters.dir) setFilters({ ...filters, dir: s === "due" ? "desc" : "asc" });
      else setFilters({ ...filters, sort: undefined, dir: undefined });
    } else setFilters({ ...filters, sort: s, dir: undefined });
  };

  const loading = list.isLoading || meta.isLoading;
  const n = countFilters(filters) + (filters.q ? 1 : 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-4 py-3 md:px-6">
        <FiltersBar
          meta={m}
          filters={filters}
          onChange={setFilters}
          groupBy={groupBy}
          onGroupBy={(g) => setPrefs((p) => ({ ...p, groupBy: g }))}
          columns={columns}
          onColumns={(c) => setPrefs((p) => ({ ...p, columns: c }))}
          scrum={scrum}
          right={
            <>
              <SavedViewsMenu projectKey={projectKey} prefs={prefs} onApply={(p) => setPrefs(p)} />
              <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">{list.data ? `${list.data.total} ticket${list.data.total === 1 ? "" : "s"}` : ""}</span>
            </>
          }
        />
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto">
        {loading ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          n ? (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX />
                </EmptyMedia>
                <EmptyTitle>No tickets match</EmptyTitle>
                <EmptyDescription>Try fewer filters or a different search.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" size="sm" onClick={() => setFilters({ include_done: filters.include_done, sort: filters.sort, dir: filters.dir })}>
                  Clear filters
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ListTodo />
                </EmptyMedia>
                <EmptyTitle>No tickets yet</EmptyTitle>
                <EmptyDescription>Create the first ticket for this project. Press C anywhere to create one quickly.</EmptyDescription>
              </EmptyHeader>
              {canEdit ? (
                <EmptyContent>
                  <Button size="sm" onClick={() => create.open("item", { projectKey })}>
                    <Plus /> New ticket
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          )
        ) : (
          <PendingCtx.Provider value={pendingMap}>
            <table className="w-full min-w-max border-separate border-spacing-0 text-[13px]">
              <thead className="sticky top-0 z-20">
                <tr>
                  {leafHeaders.map((h, i) => {
                    const s = SORTABLE[h.column.id];
                    const sorted = s && filters.sort === s;
                    return (
                      <th
                        key={h.id}
                        className={cn(
                          "h-9 border-b bg-muted px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground",
                          i === 0 && "sticky left-0 z-10 w-[min(68vw,480px)] min-w-[min(68vw,480px)] pl-4 md:pl-6",
                          i > 0 && "min-w-32",
                        )}
                      >
                        {h.column.id === "ticket" && canEdit ? (
                          <Checkbox
                            aria-label="Select all"
                            className="mr-3 align-middle"
                            checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? "indeterminate" : false}
                            onCheckedChange={(c) => table.toggleAllRowsSelected(!!c)}
                          />
                        ) : null}
                        <button
                          type="button"
                          disabled={!s}
                          onClick={() => sortBy(h.column.id)}
                          className={cn("inline-flex items-center gap-1", s && "hover:text-foreground", sorted && "text-foreground")}
                        >
                          <table.FlexRender header={h} />
                          {sorted ? filters.dir === "asc" || (!filters.dir && s === "due") ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <GroupRows key={g.key} group={g} span={leafHeaders.length} collapsed={collapsed.has(g.key)} onToggle={() => setCollapsed((c) => toggleSet(c, g.key))} show={groupBy !== "none"}>
                    {g.items.map((it) => {
                      const row = rowById.get(it.id);
                      if (!row) return null;
                      return (
                        <tr
                          key={row.id}
                          ref={fxRef(it.id)}
                          data-state={row.getIsSelected() ? "selected" : undefined}
                          aria-busy={pendingMap.has(it.id) || undefined}
                          className="group cursor-pointer outline-none focus-visible:[&>td]:bg-accent/60"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter") sheet.open(it.project_key, it.number);
                            else if (e.key === "x" && canEdit) row.toggleSelected();
                            else if (e.key === "ArrowDown" || e.key === "j") (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
                            else if (e.key === "ArrowUp" || e.key === "k") (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
                            else return;
                            e.preventDefault();
                          }}
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest("button,a,input,[role=checkbox]")) return;
                            sheet.open(it.project_key, it.number);
                          }}
                        >
                          {row.getVisibleCells().map((cell, i) => (
                            <td
                              key={cell.id}
                              className={cn(
                                "h-10 border-b bg-background px-2 py-0 align-middle transition-colors group-hover:bg-accent group-data-[state=selected]:bg-[color-mix(in_oklch,var(--primary)_6%,var(--background))]",
                                i === 0 && "sticky left-0 z-10 max-w-[min(68vw,480px)] pl-4 md:pl-6",
                              )}
                            >
                              <table.FlexRender cell={cell} />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </GroupRows>
                ))}
              </tbody>
            </table>
          </PendingCtx.Provider>
        )}
        {list.data && list.data.total > items.length ? (
          <div className="flex items-center justify-center gap-3 py-4 text-sm text-muted-foreground">
            Showing {items.length} of {list.data.total}
            <Button variant="outline" size="sm" onClick={() => setLimit((l) => Math.min(l + 500, 1000))} disabled={limit >= 1000}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>

      {selectedIds.length && m ? <BulkBar projectKey={projectKey} meta={m} ids={selectedIds} scrum={scrum} onClear={() => setSelection({})} /> : null}
    </div>
  );
}

function toggleSet(s: Set<string>, k: string) {
  const n = new Set(s);
  if (n.has(k)) n.delete(k);
  else n.add(k);
  return n;
}

type Group = { key: string; label: ReactNode; items: ItemRow[] };

function groupRows(items: ItemRow[], by: GroupBy, meta: ProjectMeta | undefined, people: ReturnType<typeof usePeople>["data"]): Group[] {
  if (by === "none") return [{ key: "all", label: null, items }];
  const map = new Map<string, ItemRow[]>();
  const keyOf = (i: ItemRow) => (by === "status" ? i.status_id : by === "assignee" ? (i.assignee_id ?? "none") : i.priority);
  for (const i of items) {
    const k = keyOf(i);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(i);
  }
  let order: string[];
  if (by === "status") order = (meta?.statuses ?? []).map((s) => s.id);
  else if (by === "priority") order = ["urgent", "high", "medium", "low", "none"];
  else order = [...map.keys()].sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : (personName(people, a)?.display_name ?? "").localeCompare(personName(people, b)?.display_name ?? "")));
  return order
    .filter((k) => map.has(k))
    .map((k) => {
      let label: ReactNode = k;
      if (by === "status") {
        const s = meta?.statuses.find((x) => x.id === k);
        label = (
          <span className="flex items-center gap-2">
            <StatusIcon category={s?.category ?? "todo"} color={s?.color} />
            {s?.name ?? "Unknown"}
          </span>
        );
      } else if (by === "priority") {
        const p = k as keyof typeof PRIORITY_META;
        label = (
          <span className="flex items-center gap-2">
            <PriorityIcon priority={p} />
            {PRIORITY_META[p].label}
          </span>
        );
      } else {
        const p = personName(people, k === "none" ? null : k);
        label = (
          <span className="flex items-center gap-2">
            <UserAvatar user={p} size="xs" />
            {p?.display_name ?? "Unassigned"}
          </span>
        );
      }
      return { key: k, label, items: map.get(k)! };
    });
}

function GroupRows({ group, span, collapsed, onToggle, show, children }: { group: Group; span: number; collapsed: boolean; onToggle: () => void; show: boolean; children: ReactNode }) {
  return (
    <>
      {show ? (
        <tr>
          <td colSpan={span} className="h-9 border-b bg-muted/25 p-0">
            <button type="button" onClick={onToggle} className="sticky left-0 flex h-9 items-center gap-2 px-4 text-[13px] font-medium md:px-6">
              {collapsed ? <ChevronRight className="size-3.5 text-muted-foreground" /> : <ChevronDown className="size-3.5 text-muted-foreground" />}
              {group.label}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">{group.items.length}</span>
            </button>
          </td>
        </tr>
      ) : null}
      {collapsed ? null : children}
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="flex h-10 items-center gap-4 px-4 md:px-6">
          <Skeleton className="size-4" />
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5" style={{ width: `${30 + ((i * 37) % 40)}%` }} />
          <div className="flex-1" />
          <Skeleton className="hidden h-5 w-20 sm:block" />
          <Skeleton className="hidden size-5 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ pending cells */

/** Ticket id → fields still being saved (cells read it to show a small spinner). */
const PendingCtx = createContext<Map<string, Set<string>>>(new Map());
function PF({ id, f, children }: { id: string; f: string; children: (pending: boolean) => ReactNode }) {
  const pending = !!useContext(PendingCtx).get(id)?.has(f);
  return <>{children(pending)}</>;
}

/* ------------------------------------------------------------------ bulk actions */

function BulkBar({ projectKey, meta, ids, scrum, onClear }: { projectKey: string; meta: ProjectMeta; ids: string[]; scrum: boolean; onClear: () => void }) {
  const bulk = useBulkUpdate(projectKey);
  const n = ids.length;
  const run = (body: Parameters<typeof bulk.mutate>[0], msg: string) => {
    const t = startActionToast(`Updating ${n} ticket${n === 1 ? "" : "s"}…`);
    bulk.mutate(body, {
      onSuccess: (r) => {
        t.success(`${msg} (${r.updated})`);
        if (body.trash) onClear();
      },
      // The hook rolls back and shows the error; just drop the loading toast.
      onError: () => t.dismiss(),
    });
  };
  const busy = bulk.isPending;
  const statusName = (id: string) => meta.statuses.find((s) => s.id === id)?.name;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-popover p-1.5 shadow-xl">
        <span className="flex shrink-0 items-center gap-1.5 px-2 text-sm font-medium tabular-nums" aria-busy={busy || undefined}>
          {ids.length} selected
          <PendingDot show={busy} />
        </span>
        <span className="h-5 w-px shrink-0 bg-border" />
        <StatusPicker meta={meta} value={null} variant="chip" align="center" onChange={(status_id) => run({ ids, set: { status_id } }, statusName(status_id) ? `Status changed to ${statusName(status_id)}` : "Status changed")} />
        <AssigneePicker value={null} variant="chip" align="center" onChange={(assignee_id) => run({ ids, set: { assignee_id } }, "Assignee changed")} />
        <PriorityPicker value={null} variant="chip" align="center" onChange={(priority) => run({ ids, set: { priority } }, "Priority changed")} />
        {scrum ? <SprintPicker meta={meta} value={null} variant="chip" align="center" onChange={(sprint_id) => run({ ids, set: { sprint_id } }, "Moved")} /> : null}
        <MilestonePicker meta={meta} value={null} variant="chip" align="center" onChange={(milestone_id) => run({ ids, set: { milestone_id } }, "Milestone set")} />
        <Picker
          multiple
          placeholder="Add labels…"
          value={[]}
          align="center"
          onChange={(v) => {
            const add = v as string[];
            if (add.length) run({ ids, labels_add: add }, "Labels added");
          }}
          options={meta.labels.map((l) => ({ value: l.id, label: l.name, icon: <span className="mx-1 size-2 rounded-full" style={{ background: l.color }} /> }))}
          trigger={<PropButton variant="chip" label="Add label" />}
        />
        <PendingButton
          variant="ghost"
          size="xs"
          aria-label="Delete"
          pending={busy && bulk.variables?.trash === true}
          className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => run({ ids, trash: true }, "Moved to Trash")}
        >
          <Trash2 /> <span className="hidden sm:inline">Delete</span>
        </PendingButton>
        <Button variant="ghost" size="icon-xs" className="shrink-0" aria-label="Clear selection" onClick={onClear}>
          <X />
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ saved views */

function SavedViewsMenu({ projectKey, prefs, onApply }: { projectKey: string; prefs: Prefs; onApply: (p: Prefs) => void }) {
  const { data: views } = useSavedViews(projectKey);
  const { data: me } = useMe();
  const m = useSavedViewMutations(projectKey);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const current = views?.find((v) => v.id === prefs.viewId);
  const mine = (v: SavedView) => v.owner_id === me?.user.user_id;
  const payload = { filters: { ...prefs.filters, groupBy: prefs.groupBy } as Record<string, unknown>, columns: prefs.columns };

  const apply = (v: SavedView) => {
    const { groupBy, ...filters } = (v.filters ?? {}) as ItemFilters & { groupBy?: GroupBy };
    onApply({ filters, groupBy: groupBy ?? "none", columns: (v.columns as ColumnId[])?.length ? (v.columns as ColumnId[]) : DEFAULT_COLUMNS, viewId: v.id });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 max-w-48" aria-busy={m.update.isPending || m.remove.isPending || undefined}>
            {m.update.isPending || m.remove.isPending ? <ButtonSpinner /> : <Bookmark className={cn(current && "fill-primary/20 text-primary")} />}
            <span className="truncate">{current?.name ?? "Views"}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Saved views</DropdownMenuLabel>
          {views?.length ? (
            views.map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => apply(v)} className="gap-2">
                <Bookmark className={cn(v.id === prefs.viewId && "text-primary")} />
                <span className="truncate">{v.name}</span>
                <span className="ml-auto text-[10px] text-muted-foreground uppercase">{v.shared ? "Shared" : "Personal"}</span>
              </DropdownMenuItem>
            ))
          ) : (
            <div className="px-2 py-1.5 text-sm text-muted-foreground">No saved views yet</div>
          )}
          <DropdownMenuSeparator />
          {current && mine(current) ? (
            <DropdownMenuItem
              onSelect={() => {
                const t = startActionToast("Updating view…");
                m.update.mutate({ id: current.id, version: current.version, ...payload }, { onSuccess: () => t.success("View updated"), onError: () => t.dismiss() });
              }}
            >
              Update “{current.name}”
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => {
              setName("");
              setShared(false);
              setSaving(true);
            }}
          >
            <Plus /> Save current view…
          </DropdownMenuItem>
          {current ? <DropdownMenuItem onSelect={() => onApply({ ...prefs, viewId: null })}>Stop using this view</DropdownMenuItem> : null}
          {current && mine(current) ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                const t = startActionToast("Deleting view…");
                m.remove.mutate(current.id, { onSuccess: () => (onApply({ ...prefs, viewId: null }), t.success("View deleted")), onError: () => t.dismiss() });
              }}
            >
              <Trash2 /> Delete view
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={saving} onOpenChange={setSaving}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Save view</DialogTitle>
            <DialogDescription>Keeps the current filters, grouping and columns.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              m.create.mutate(
                { name: name.trim(), shared, ...payload },
                {
                  onSuccess: (r) => {
                    setSaving(false);
                    onApply({ ...prefs, viewId: r.view.id });
                    toast.success("View saved");
                  },
                },
              );
            }}
          >
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My open bugs" maxLength={80} />
            <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
              <span>
                Share with the project
                <span className="block text-xs text-muted-foreground">Everyone in the project can use it; only you can change it.</span>
              </span>
              <Switch checked={shared} onCheckedChange={setShared} />
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSaving(false)}>
                Cancel
              </Button>
              <PendingButton type="submit" disabled={!name.trim()} pending={m.create.isPending}>
                Save view
              </PendingButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}


