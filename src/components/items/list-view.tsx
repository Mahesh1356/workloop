"use client";

import { Chip, ItemKey } from "@/components/common/chips";
import { useSearchParams } from "next/navigation";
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
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ListTodo, Plus, SearchX, Trash2, X } from "lucide-react";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableRowsSkeleton } from "@/components/app/skeletons";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PRIORITY_META, PriorityIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { usePeople } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { FormBadge } from "@/components/forms/fill-fields";
import { ALL_COLUMNS, DEFAULT_COLUMNS, FiltersBar, countFilters, type ColumnId, type GroupBy } from "./filters-bar";
import { useBulkUpdate, useItems, usePendingItemFields, useProjectMeta, useUpdateItem } from "./hooks";
import { useItemSheet } from "./item-sheet";
import { AssigneePicker, ComponentsPicker, DatePicker, LabelsPicker, MilestonePicker, Picker, PointsPicker, PriorityPicker, PropButton, SprintPicker, StatusPicker, personName } from "./pickers";
import type { ItemFilters, ItemRow, ProjectMeta, SavedView } from "./types";
import { fxRef } from "@/components/feedback/celebrate";
import { SavedViewsMenu } from "./saved-views-menu";
import { ApiClientError } from "@/lib/client/api";
import { WqlInput, type WqlProblem } from "@/components/wql/wql-input";
import { WqlModeToggle, type FilterMode } from "@/components/wql/mode-toggle";
import { filtersToWql, namesFromMeta, useValueSource } from "@/components/wql/values";

/** A WQL mistake from the server (400 with the place of the wrong word). */
function problemFrom(e: ApiClientError): WqlProblem {
  const d = (e.details ?? {}) as { start?: number; end?: number };
  return { message: e.message, start: d.start ?? 0, end: d.end ?? 0 };
}
import { ExportListButton } from "./export-tickets";
import { Progress } from "@/components/ui/progress";

const features = tableFeatures({ rowSelectionFeature, columnVisibilityFeature });
const col = createColumnHelper<typeof features, ItemRow>();

type Prefs = { filters: ItemFilters; groupBy: GroupBy; columns: ColumnId[]; viewId?: string | null; mode?: FilterMode };
type StoredPrefs = Partial<Prefs> & { reporterDefaultApplied?: boolean };
const prefsKey = (k: string) => `workloop:list:${k}`;
function loadPrefs(k: string): Prefs {
  const defaults: Prefs = { filters: {}, groupBy: "none", columns: DEFAULT_COLUMNS };
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) {
      const { reporterDefaultApplied, ...saved } = JSON.parse(raw) as StoredPrefs;
      const prefs = { ...defaults, ...saved };
      // Add the new default once. A saved view keeps the column selection its author chose.
      if (!reporterDefaultApplied && !prefs.viewId && !prefs.columns.includes("reporter")) {
        prefs.columns = [...prefs.columns, "reporter"];
      }
      return prefs;
    }
  } catch {
    /* ignore */
  }
  return defaults;
}

const LIST_GROUPS: GroupBy[] = ["none", "status", "assignee", "priority"];
/** A saved view as list prefs; settings only another view understands (like the Timeline's) are dropped. */
function prefsFromView(v: SavedView): Prefs {
  const { groupBy, mode, timeline: _timeline, ...filters } = (v.filters ?? {}) as ItemFilters & { groupBy?: GroupBy; mode?: FilterMode; timeline?: unknown };
  void _timeline;
  const ids = new Set(ALL_COLUMNS.map((c) => c.id));
  const cols = ((v.columns as string[]) ?? []).filter((c): c is ColumnId => ids.has(c as ColumnId));
  return { filters, groupBy: groupBy && LIST_GROUPS.includes(groupBy) ? groupBy : "none", columns: cols.length ? cols : DEFAULT_COLUMNS, viewId: v.id, mode: mode === "wql" ? "wql" : "basic" };
}

const SORTABLE: Partial<Record<string, NonNullable<ItemFilters["sort"]>>> = { ticket: "number", priority: "priority", due: "due", created: "created", updated: "updated" };

/** Project list view: filters, saved views, sortable columns, inline edits and bulk actions. */
export function ItemListView({ projectKey }: { projectKey: string }) {
  const meta = useProjectMeta(projectKey);
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(projectKey));
  // Links like /p/WL/list?component=<id> (from the Components page) show the list with just that
  // filter. Read from the router, not window.location, which changes only after this renders; and
  // not just on first render, because Next.js can bring this page back with its old state.
  const linked = useSearchParams().get("component");
  const [applied, setApplied] = useState<string | null>(null);
  if (linked !== applied) {
    setApplied(linked);
    if (linked) setPrefs((p) => ({ ...p, filters: { component: [linked] }, viewId: null, mode: "basic" }));
  }
  useEffect(() => {
    // The filter is applied now; drop it from the address so a reload keeps later changes.
    if (!linked) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("component");
    window.history.replaceState(null, "", url);
  }, [linked]);
  useEffect(() => {
    try {
      localStorage.setItem(prefsKey(projectKey), JSON.stringify({ ...prefs, reporterDefaultApplied: true }));
    } catch {
      /* ignore */
    }
  }, [prefs, projectKey]);
  const { filters, groupBy, columns } = prefs;
  const setFilters = useCallback((f: ItemFilters) => setPrefs((p) => ({ ...p, filters: f })), []);
  const [limit, setLimit] = useState(500);
  // WL-31: in WQL mode the query replaces the other filters (column sorting still works).
  const wqlMode = prefs.mode === "wql";
  const list = useItems(projectKey, wqlMode ? { wql: filters.wql, sort: filters.sort, dir: filters.dir, limit } : { ...filters, wql: undefined, limit });
  const wqlProblem = wqlMode && list.error instanceof ApiClientError && list.error.status === 400 ? problemFrom(list.error) : null;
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
  const wqlNames = useMemo(() => namesFromMeta(m), [m]);
  const valueSource = useValueSource(wqlNames, people);
  const setMode = (mode: FilterMode) =>
    setPrefs((p) => ({
      ...p,
      mode,
      // Switching to WQL turns the picked filters into a query, so nothing is lost.
      filters: mode === "wql" && !p.filters.wql?.trim() ? { ...p.filters, wql: filtersToWql(p.filters, m, people) } : p.filters,
    }));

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
              <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} />
              <ItemKey className="md:w-14">{it.key}</ItemKey>
              <span data-fx-title className={cn("truncate font-medium", it.status_category === "done" && "text-muted-foreground")}>{it.title}</span>
              {it.is_blocked ? <Chip tone="danger">Blocked</Chip> : null}
              {it.form_id ? <FormBadge /> : null}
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
        cell: ({ row }) => <PF id={row.original.id} f="priority">{(p) => <PriorityPicker value={row.original.priority} priorityId={row.original.priority_id} projectId={row.original.project_id} variant="cell" pending={p} disabled={!canEdit} onChange={(v) => update.mutate({ item: row.original, patch: v })} />}</PF>,
      }),
      col.display({
        id: "assignee",
        header: "Assignee",
        cell: ({ row }) => <PF id={row.original.id} f="assignee_id">{(p) => <AssigneePicker value={row.original.assignee_id} variant="cell" pending={p} disabled={!canEdit} onChange={(assignee_id) => update.mutate({ item: row.original, patch: { assignee_id } })} />}</PF>,
      }),
      col.display({
        id: "reporter",
        header: "Reporter",
        cell: ({ row }) => {
          const id = row.original.reporter_id;
          const reporter = personName(people, id);
          const name = reporter?.display_name ?? (id ? "Unknown" : "—");
          return (
            <span className={cn("flex min-w-0 items-center gap-2 px-1.5 text-ui", !reporter && "text-muted-foreground")} title={reporter?.display_name}>
              {reporter ? <UserAvatar user={reporter} size="xs" /> : null}
              <span className="truncate">{name}</span>
            </span>
          );
        },
      }),
      col.display({
        id: "labels",
        header: "Labels",
        cell: ({ row }) => (
          <PF id={row.original.id} f="label_ids">{(p) => <LabelsPicker meta={m} projectKey={projectKey} value={row.original.label_ids} variant="cell" pending={p} disabled={!canEdit} onChange={(label_ids) => update.mutate({ item: row.original, patch: { label_ids } })} />}</PF>
        ),
      }),
      col.display({
        id: "components",
        header: "Components",
        cell: ({ row }) => (
          <PF id={row.original.id} f="component_ids">{(p) => <ComponentsPicker meta={m} value={row.original.component_ids} variant="cell" pending={p} disabled={!canEdit} onChange={(component_ids) => update.mutate({ item: row.original, patch: { component_ids } })} />}</PF>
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
              <Progress className="w-12" value={(row.original.children_done / row.original.children) * 100} color="var(--status-done)" />
              {row.original.children_done}/{row.original.children}
            </span>
          ) : (
            <span className="px-1.5 text-muted-foreground/50">–</span>
          ),
      }),
      col.display({ id: "created", header: "Created", cell: ({ row }) => <span className="px-1.5 text-xs text-muted-foreground">{relativeTime(row.original.created_at)}</span> }),
      col.display({ id: "updated", header: "Updated", cell: ({ row }) => <span className="px-1.5 text-xs text-muted-foreground">{relativeTime(row.original.updated_at)}</span> }),
    ],
    [m, canEdit, projectKey, update, people],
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

  // Running a different WQL query shows the shimmer instead of the previous query's rows.
  const wqlText = wqlMode ? (filters.wql ?? "") : "";
  const [settledWql, setSettledWql] = useState(wqlText);
  if (list.data && !list.isPlaceholderData && settledWql !== wqlText) setSettledWql(wqlText);
  const loading = list.isLoading || meta.isLoading || (wqlMode && list.isFetching && list.isPlaceholderData && settledWql !== wqlText);
  const n = wqlMode ? (filters.wql?.trim() ? 1 : 0) : countFilters(filters) + (filters.q ? 1 : 0);
  const savedViews = (
    <SavedViewsMenu
      projectKey={projectKey}
      viewId={prefs.viewId}
      payload={{ filters: { ...prefs.filters, groupBy: prefs.groupBy, mode: prefs.mode ?? "basic" } as Record<string, unknown>, columns: prefs.columns, view_type: "list" }}
      onApply={(v) => setPrefs(v ? prefsFromView(v) : { ...prefs, viewId: null })}
    />
  );
  const exportAndCount = (
    <>
      <ExportListButton projectKey={projectKey} filters={wqlMode ? { wql: filters.wql, sort: filters.sort, dir: filters.dir } : { ...filters, wql: undefined }} meta={m} columns={columns.filter((c) => visibility[c])} />
      <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">{list.data ? `${list.data.total} ticket${list.data.total === 1 ? "" : "s"}` : ""}</span>
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-4 py-3 md:px-6">
        {wqlMode ? (
          <div className="flex flex-wrap items-start gap-2" data-testid="wql-bar">
            <WqlModeToggle mode="wql" onChange={setMode} />
            <WqlInput
              value={filters.wql ?? ""}
              onRun={(q) => setFilters({ ...filters, wql: q, sort: undefined, dir: undefined })}
              values={valueSource}
              customFields={wqlNames?.custom_fields}
              problem={wqlProblem}
              className="min-w-[16rem] basis-80"
            />
            <div className="flex h-8 items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setMode("basic")}>Go back to filter</Button>
              {savedViews}
              {exportAndCount}
            </div>
          </div>
        ) : (
        <FiltersBar
          left={<WqlModeToggle mode="basic" onChange={setMode} />}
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
              {savedViews}
              {exportAndCount}
            </>
          }
        />
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto">
        {!loading && items.length === 0 ? (
          n ? (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX />
                </EmptyMedia>
                <EmptyTitle>No tickets match</EmptyTitle>
                <EmptyDescription>{wqlMode ? (wqlProblem ? "Fix the query above and search again." : "Try a different query.") : "Try fewer filters or a different search."}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" size="sm" onClick={() => setFilters(wqlMode ? { ...filters, wql: "" } : { include_done: filters.include_done, sort: filters.sort, dir: filters.dir })}>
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
            <table className="w-full min-w-max border-separate border-spacing-0 text-ui" aria-busy={loading || undefined}>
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
                {loading ? <TableRowsSkeleton columns={leafHeaders.length} /> : groups.map((g) => (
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
            <button type="button" onClick={onToggle} className="sticky left-0 flex h-9 items-center gap-2 px-4 text-ui font-medium md:px-6">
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
    // A promise, not mutate() callbacks: after a delete the tickets leave the list and this bar
    // unmounts, and React Query skips the callbacks of an unmounted caller (the message got stuck).
    bulk.mutateAsync(body).then(
      (r) => {
        t.success(`${msg} (${r.updated})`);
        if (body.trash) onClear();
      },
      // The hook rolls back and shows the error; just drop the loading toast.
      () => t.dismiss(),
    );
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
        <PriorityPicker value={null} variant="chip" align="center" onChange={({ priority }) => run({ ids, set: { priority } }, "Priority changed")} />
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
