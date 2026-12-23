"use client";

import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingProps, usePendingSet } from "@/components/common/pending";
import {
  ArrowRightLeft,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronRight,
  GripVertical,
  Inbox,
  ListTodo,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Target,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ViewHeader } from "@/components/common/page";
import { Chip, ItemKey } from "@/components/common/chips";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { DynamicIcon, PriorityIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useItemSheet } from "@/components/items/item-sheet";
import { ApiClientError } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { DueChip, LabelDots, PointsChip, type CardLookups } from "./card";
import { errorText, moveItem, pk, useBacklog, useDeleteSprint, useMoveToSprint, type MoveBody } from "./hooks";
import { CompleteSprintDialog, SprintFormDialog, StartSprintDialog } from "./sprint-dialogs";
import { canEdit, type BacklogData, type BacklogSprint, type Card } from "./types";
import { byId, pct, sprintRange, sprintTimeLeft } from "./utils";

const BACKLOG = "backlog";
const cid = (sprintId: string | null) => (sprintId ? `s:${sprintId}` : BACKLOG);
const sprintOf = (container: string) => (container === BACKLOG ? null : container.slice(2));

type Lists = Record<string, string[]>;

function toLists(d: BacklogData | undefined): Lists {
  const out: Lists = {};
  for (const s of d?.sprints ?? []) out[cid(s.id)] = s.items.map((i) => i.id);
  out[BACKLOG] = (d?.backlog ?? []).map((i) => i.id);
  return out;
}

function findList(lists: Lists, id: string) {
  if (id in lists) return id;
  return Object.keys(lists).find((k) => lists[k]!.includes(id));
}

export function BacklogView({ projectKey }: { projectKey: string }) {
  const qc = useQueryClient();
  const sheet = useItemSheet();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [local, setLocal] = useState<Lists | null>(null);
  const [pending, setPending] = useState(0);
  const moving = usePendingSet<string>();
  const trackMove = moving.run;
  const [selected, setSelected] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const startList = useRef<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const q = useBacklog(projectKey, activeId !== null || pending > 0);
  const data = q.data;
  const project = data?.project;
  const editable = canEdit(project?.my_role);
  const scrum = project?.method === "scrum";
  const bulk = useMoveToSprint(projectKey);

  const lookups: CardLookups = useMemo(
    () => ({
      types: byId(data?.types),
      labels: byId(data?.labels),
      statuses: byId(data?.statuses),
      people: new Map((data?.people ?? []).map((p) => [p.user_id, p])),
    }),
    [data?.types, data?.labels, data?.statuses, data?.people],
  );
  const itemsById = useMemo(() => {
    const m = new Map<string, Card>();
    for (const s of data?.sprints ?? []) for (const i of s.items) m.set(i.id, i);
    for (const i of data?.backlog ?? []) m.set(i.id, i);
    return m;
  }, [data]);
  const lists = useMemo(() => toLists(data), [data]);
  const view = local ?? lists;
  const flatOrder = useMemo(() => Object.values(lists).flat(), [lists]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const commitMove = useCallback(
    async (id: string, from: string, to: string, beforeId: string | null, afterId: string | null) => {
      const key = pk.backlog(projectKey);
      const snap = qc.getQueryData<BacklogData>(key);
      const item = itemsById.get(id);
      if (!snap || !item) return;
      const targetSprint = sprintOf(to);
      const moved: Card = { ...item, sprint_id: scrum ? targetSprint : item.sprint_id };
      const place = (arr: Card[]) => {
        const rest = arr.filter((i) => i.id !== id);
        let at = rest.length;
        if (beforeId && rest.some((i) => i.id === beforeId)) at = rest.findIndex((i) => i.id === beforeId) + 1;
        else if (afterId && rest.some((i) => i.id === afterId)) at = rest.findIndex((i) => i.id === afterId);
        rest.splice(at, 0, moved);
        return rest;
      };
      const strip = (arr: Card[]) => arr.filter((i) => i.id !== id);
      qc.setQueryData<BacklogData>(key, {
        ...snap,
        sprints: snap.sprints.map((s) => ({ ...s, items: cid(s.id) === to ? place(s.items) : cid(s.id) === from ? strip(s.items) : s.items })),
        backlog: to === BACKLOG ? place(snap.backlog) : from === BACKLOG ? strip(snap.backlog) : snap.backlog,
      });
      const body: MoveBody = { version: item.version };
      if (scrum && from !== to) body.sprint_id = targetSprint;
      if (beforeId) body.rank_before_id = beforeId;
      if (afterId) body.rank_after_id = afterId;
      setPending((n) => n + 1);
      try {
        const saved = await trackMove(id, () => moveItem(id, body));
        qc.setQueryData<BacklogData>(key, (cur) => {
          if (!cur) return cur;
          const upd = (arr: Card[]) => arr.map((i) => (i.id === id ? { ...i, version: saved.version, rank: saved.rank, sprint_id: saved.sprint_id ?? null } : i));
          return { ...cur, sprints: cur.sprints.map((s) => ({ ...s, items: upd(s.items) })), backlog: upd(cur.backlog) };
        });
        if (scrum && from !== to) {
          const name = targetSprint ? snap.sprints.find((sp) => sp.id === targetSprint)?.name : null;
          toast.success(`${item.key} moved to ${name ?? "the backlog"}`, { id: `backlog-move-${id}` });
        }
      } catch (err) {
        qc.setQueryData<BacklogData>(key, snap);
        toast.error(err instanceof ApiClientError && err.status === 409 ? "This ticket changed while you were moving it" : "Couldn't move the ticket", {
          id: `backlog-move-${id}`,
          description: err instanceof ApiClientError && err.status === 409 ? "The backlog was refreshed. Try again." : errorText(err),
        });
      } finally {
        setPending((n) => n - 1);
        void qc.invalidateQueries({ queryKey: pk.all });
      }
    },
    [qc, projectKey, itemsById, scrum, trackMove],
  );

  const reset = () => {
    setActiveId(null);
    setLocal(null);
    startList.current = null;
  };

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id);
    setActiveId(id);
    setLocal(lists);
    startList.current = findList(lists, id) ?? null;
  };

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) return;
    setLocal((cur) => {
      if (!cur) return cur;
      const from = findList(cur, String(active.id));
      const to = findList(cur, String(over.id));
      if (!from || !to || from === to) return cur;
      const toList = [...cur[to]!];
      const overIndex = toList.indexOf(String(over.id));
      const below = over.rect && active.rect.current.translated ? active.rect.current.translated.top > over.rect.top + over.rect.height / 2 : false;
      toList.splice(overIndex >= 0 ? overIndex + (below ? 1 : 0) : toList.length, 0, String(active.id));
      return { ...cur, [from]: cur[from]!.filter((x) => x !== active.id), [to]: toList };
    });
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    const id = String(active.id);
    const cur = local;
    const origin = startList.current;
    if (!over || !cur || !origin) return reset();
    const to = findList(cur, id);
    if (!to) return reset();
    let list = cur[to]!;
    const overId = String(over.id);
    if (overId !== to && list.includes(overId)) list = arrayMove(list, list.indexOf(id), list.indexOf(overId));
    const index = list.indexOf(id);
    if (to === origin && index === lists[origin]!.indexOf(id)) return reset();
    void commitMove(id, origin, to, index > 0 ? list[index - 1]! : null, index < list.length - 1 ? list[index + 1]! : null);
    reset();
  };

  const onRowClick = (e: MouseEvent, card: Card) => {
    if (e.shiftKey && anchor.current) {
      const a = flatOrder.indexOf(anchor.current);
      const b = flatOrder.indexOf(card.id);
      if (a >= 0 && b >= 0) {
        const range = flatOrder.slice(Math.min(a, b), Math.max(a, b) + 1);
        setSelected((s) => Array.from(new Set([...s, ...range])));
        return;
      }
    }
    if (e.metaKey || e.ctrlKey) {
      toggleSelect(card.id);
      return;
    }
    if (selected.length) {
      toggleSelect(card.id);
      return;
    }
    sheet.open(projectKey, card.number);
  };

  const toggleSelect = (id: string) => {
    anchor.current = id;
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const bulkMove = async (sprintId: string | null, label: string) => {
    const ids = selected;
    try {
      const r = await bulk.mutateAsync({ item_ids: ids, sprint_id: sprintId });
      toast.success(`Moved ${r.moved} ticket${r.moved === 1 ? "" : "s"} to ${label}`);
      setSelected([]);
    } catch (err) {
      toast.error("Couldn't move the tickets", { description: errorText(err) });
    }
  };

  if (q.isLoading && !data) return <BacklogSkeleton />;
  if (q.error && !data) {
    return (
      <Empty className="m-6 border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>Couldn&apos;t load the backlog</EmptyTitle>
          <EmptyDescription>{errorText(q.error)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button variant="outline" onClick={() => q.refetch()}>Try again</Button></EmptyContent>
      </Empty>
    );
  }
  if (!data || !project) return null;

  const backlogPoints = data.backlog.reduce((n, i) => n + (i.story_points ?? 0), 0);
  const activeCard = activeId ? itemsById.get(activeId) : undefined;
  const bulkIds = bulk.isPending ? bulk.variables?.item_ids : undefined;
  const isPending = (id: string) => moving.has(id) || !!bulkIds?.includes(id);
  const rowProps = { lookups, editable, selected, onRowClick, onToggle: toggleSelect, activeId, showStatus: !scrum, isPending };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        icon={ListTodo}
        title="Backlog"
        meta={
          <span>
            {data.backlog.length} ticket{data.backlog.length === 1 ? "" : "s"} · {backlogPoints} pts
            {scrum ? ` · ${data.sprints.length} sprint${data.sprints.length === 1 ? "" : "s"} planned` : ""}
          </span>
        }
        actions={
          scrum && editable ? (
            <Button size="sm" className="h-8" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" /> Create sprint
            </Button>
          ) : null
        }
      />

      <div className="flex-1 overflow-y-auto">
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={reset}>
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4 pb-28 md:px-6">
            {data.sprints.map((s) => (
              <SprintBox key={s.id} projectKey={projectKey} sprint={s} ids={view[cid(s.id)] ?? []} itemsById={itemsById} editable={editable} sprintDays={project.sprint_days} rowProps={rowProps} />
            ))}
            {scrum && !data.sprints.length && editable ? (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-6 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.03] hover:text-foreground"
              >
                <Plus className="size-4" /> Plan your first sprint
              </button>
            ) : null}
            <ListBox
              id={BACKLOG}
              title={
                <span className="flex items-center gap-2">
                  <Inbox className="size-4 text-muted-foreground" /> Backlog
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">{data.backlog.length}</span>
                </span>
              }
              right={<span className="text-xs text-muted-foreground tabular-nums">{backlogPoints} pts</span>}
              ids={view[BACKLOG] ?? []}
              itemsById={itemsById}
              rowProps={rowProps}
              empty={
                scrum
                  ? "The backlog is empty. New tickets land here until you plan them into a sprint."
                  : "Nothing waiting. New tickets that aren't done show here in priority order."
              }
            />
          </div>
          <DragOverlay dropAnimation={{ duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
            {activeCard ? <Row card={activeCard} {...rowProps} overlay /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {selected.length ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border bg-popover px-3 py-2 shadow-xl">
            <span className="text-sm font-medium tabular-nums">{selected.length} selected</span>
            {scrum && editable ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <PendingButton size="sm" className="h-8" pending={bulk.isPending}>
                    <ArrowRightLeft className="size-3.5" /> Move to sprint
                  </PendingButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" side="top" className="w-56">
                  <DropdownMenuLabel>Move {selected.length} to</DropdownMenuLabel>
                  {data.sprints.map((s) => (
                    <DropdownMenuItem key={s.id} onSelect={() => void bulkMove(s.id, s.name)}>
                      {s.state === "active" ? <Play className="size-3.5 text-emerald-500" /> : <CalendarRange className="size-3.5" />}
                      <span className="truncate">{s.name}</span>
                    </DropdownMenuItem>
                  ))}
                  {data.sprints.length ? <DropdownMenuSeparator /> : null}
                  <DropdownMenuItem onSelect={() => void bulkMove(null, "the backlog")}>
                    <Inbox className="size-3.5" /> Backlog
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button size="icon-sm" variant="ghost" className="size-8" onClick={() => setSelected([])} aria-label="Clear selection">
              <X className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}

      <SprintFormDialog projectKey={projectKey} sprintDays={project.sprint_days} open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

type RowProps = {
  lookups: CardLookups;
  editable: boolean;
  selected: string[];
  onRowClick: (e: MouseEvent, c: Card) => void;
  onToggle: (id: string) => void;
  activeId: string | null;
  showStatus: boolean;
  /** Its move is still being saved. */
  isPending: (id: string) => boolean;
};

function SprintBox({
  projectKey,
  sprint,
  ids,
  itemsById,
  editable,
  sprintDays,
  rowProps,
}: {
  projectKey: string;
  sprint: BacklogSprint;
  ids: string[];
  itemsById: Map<string, Card>;
  editable: boolean;
  sprintDays: number;
  rowProps: RowProps;
}) {
  const [startOpen, setStartOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useDeleteSprint(projectKey);
  const active = sprint.state === "active";
  const cap = sprint.capacity_points;
  const over = cap != null && sprint.points_total > cap;
  const fill = cap ? Math.min(100, pct(sprint.points_total, cap)) : 0;

  return (
    <>
      <ListBox
        id={cid(sprint.id)}
        highlight={active}
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate">{sprint.name}</span>
            {active ? <Badge className="h-5 bg-emerald-500/15 px-1.5 text-[11px] text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400">Active</Badge> : null}
            <span className="inline-flex flex-wrap items-center gap-1 text-xs font-normal text-muted-foreground">
              <CalendarRange className="size-3.5" /> <span className="whitespace-nowrap">{sprintRange(sprint)}</span>
              {active ? <span className="ml-1 whitespace-nowrap text-foreground/70">· {sprintTimeLeft(sprint)}</span> : null}
            </span>
            <span className="text-xs font-normal text-muted-foreground tabular-nums">· {sprint.count} tickets</span>
          </span>
        }
        subtitle={sprint.goal ? <span className="inline-flex items-center gap-1.5"><Target className="size-3.5 shrink-0" /><span className="truncate">{sprint.goal}</span></span> : null}
        right={
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 sm:flex" title={cap ? `${sprint.points_total} of ${cap} points capacity` : `${sprint.points_total} points`}>
              {cap ? (
                <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                  <span className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-red-500" : "bg-primary")} style={{ width: `${fill}%` }} />
                </span>
              ) : null}
              <span className={cn("text-xs tabular-nums text-muted-foreground", over && "font-medium text-red-600 dark:text-red-400")}>
                {sprint.points_total}{cap ? ` / ${cap}` : ""} pts
              </span>
            </div>
            {editable ? (
              active ? (
                <Button size="xs" variant="outline" onClick={() => setCompleteOpen(true)}><CheckCircle2 className="size-3.5" /> Complete</Button>
              ) : (
                <Button size="xs" variant="outline" onClick={() => setStartOpen(true)}><Play className="size-3.5" /> Start</Button>
              )
            ) : null}
            {editable ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-xs" variant="ghost" aria-label={`${sprint.name} actions`}><MoreHorizontal /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditOpen(true)}><Pencil className="size-3.5" /> Edit sprint</DropdownMenuItem>
                  {!active ? (
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}><Trash2 className="size-3.5" /> Delete sprint</DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
        ids={ids}
        itemsById={itemsById}
        rowProps={rowProps}
        empty={editable ? "Drag tickets here from the backlog, or select some and use Move to sprint." : "No tickets in this sprint yet."}
      />
      <StartSprintDialog projectKey={projectKey} sprint={sprint} sprintDays={sprintDays} open={startOpen} onOpenChange={setStartOpen} />
      {active ? <CompleteSprintDialog projectKey={projectKey} sprint={sprint} open={completeOpen} onOpenChange={setCompleteOpen} /> : null}
      <SprintFormDialog projectKey={projectKey} sprint={sprint} open={editOpen} onOpenChange={setEditOpen} />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {sprint.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its {sprint.count} ticket{sprint.count === 1 ? "" : "s"} go back to the backlog. Tickets are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                const t = startActionToast(`Deleting ${sprint.name}…`);
                remove.mutate(sprint.id, {
                  onSuccess: () => t.success(`${sprint.name} deleted`),
                  onError: (e) => t.fail(`Couldn't delete the sprint: ${errorText(e)}`),
                });
              }}
            >
              Delete sprint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ListBox({
  id,
  title,
  subtitle,
  right,
  ids,
  itemsById,
  rowProps,
  empty,
  highlight,
}: {
  id: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  ids: string[];
  itemsById: Map<string, Card>;
  rowProps: RowProps;
  empty: string;
  highlight?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <section
        className={cn(
          "overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors",
          highlight && "border-emerald-500/25",
          isOver && "border-primary/40 ring-2 ring-primary/10",
        )}
      >
        <header className="flex flex-wrap items-start gap-x-2 gap-y-2 border-b bg-muted/30 px-3 py-2.5">
          <CollapsibleTrigger asChild>
            <button type="button" className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={open ? "Collapse" : "Expand"}>
              <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} />
            </button>
          </CollapsibleTrigger>
          <div className="min-w-0 flex-1 basis-56">
            <div className="text-sm font-semibold">{title}</div>
            {subtitle ? <div className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</div> : null}
          </div>
          {right ? <div className="ml-auto shrink-0">{right}</div> : null}
        </header>
        <CollapsibleContent>
          <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
            <div ref={setNodeRef} className="min-h-12 divide-y">
              {ids.map((iid) => {
                const c = itemsById.get(iid);
                return c ? <SortableRow key={iid} card={c} {...rowProps} /> : null;
              })}
              {!ids.length ? <p className="px-4 py-5 text-center text-xs text-muted-foreground">{empty}</p> : null}
            </div>
          </SortableContext>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

function SortableRow({ card, ...p }: RowProps & { card: Card }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: card.id, disabled: !p.editable || p.isPending(card.id) });
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && p.activeId !== card.id) {
      e.preventDefault();
      p.onRowClick(e as unknown as MouseEvent, card);
      return;
    }
    if (e.key === "x" || e.key === "X") {
      e.preventDefault();
      p.onToggle(card.id);
      return;
    }
    listeners?.onKeyDown?.(e);
  };
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      aria-roledescription="Draggable ticket"
      aria-label={`${card.key} ${card.title}`}
      className="outline-none focus-visible:bg-accent/60"
    >
      <Row card={card} {...p} dragging={p.activeId === card.id} />
    </div>
  );
}

function Row({
  card,
  lookups,
  selected,
  onRowClick,
  onToggle,
  editable,
  showStatus,
  dragging,
  overlay,
  isPending,
}: RowProps & { card: Card; dragging?: boolean; overlay?: boolean }) {
  const saving = !overlay && isPending(card.id);
  const type = lookups.types.get(card.type_id);
  const status = lookups.statuses.get(card.status_id);
  const person = card.assignee_id ? lookups.people.get(card.assignee_id) : undefined;
  const isSel = selected.includes(card.id);
  const done = card.category === "done";
  return (
    <div
      onClick={(e) => onRowClick(e, card)}
      {...pendingProps(saving)}
      className={cn(
        "group/row flex cursor-pointer items-center gap-2 bg-card px-2 py-2 text-[13px] transition-[background-color,opacity] select-none hover:bg-accent/50 sm:px-3",
        saving && !dragging && "opacity-70",
        isSel && "bg-primary/[0.06] hover:bg-primary/[0.09]",
        dragging && "opacity-40",
        overlay && "rounded-lg border shadow-xl ring-1 ring-primary/20",
      )}
    >
      {editable ? <GripVertical className="hidden size-3.5 shrink-0 text-muted-foreground/40 group-hover/row:text-muted-foreground sm:block" aria-hidden /> : null}
      <button
        type="button"
        role="checkbox"
        aria-checked={isSel}
        aria-label={`Select ${card.key}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggle(card.id);
        }}
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded border transition-opacity",
          isSel ? "border-primary bg-primary text-primary-foreground" : "opacity-60 group-hover/row:opacity-100 sm:opacity-0",
        )}
      >
        {isSel ? <Check className="size-3" /> : null}
      </button>
      {status && (showStatus || done) ? <StatusIcon category={status.category} color={status.color} className="size-3.5" /> : null}
      <DynamicIcon name={type?.icon} color={type?.color} className="size-3.5" />
      <ItemKey done={done} className="truncate sm:w-20">{card.key}</ItemKey>
      <span className={cn("min-w-0 flex-1 truncate font-medium", done && "text-muted-foreground")}>{card.title}</span>
      <PendingDot show={saving} />
      {card.is_blocked ? <TriangleAlert className="size-3.5 shrink-0 text-red-500" aria-label="Blocked" /> : null}
      <span className="hidden md:inline-flex"><LabelDots ids={card.labels} labels={lookups.labels} max={2} /></span>
      {showStatus && status ? <Chip className="hidden bg-transparent font-normal lg:inline-flex">{status.name}</Chip> : null}
      <span className="hidden sm:inline-flex"><DueChip due={card.due_date} done={done} /></span>
      {card.priority !== "none" ? <PriorityIcon priority={card.priority} className="size-3.5" /> : null}
      <PointsChip points={card.story_points} className={card.story_points == null ? "" : undefined} />
      <UserAvatar user={person ?? null} size="xs" />
    </div>
  );
}

function BacklogSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-3 py-4 md:px-6">
      <Skeleton className="h-7 w-40" />
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border">
          <Skeleton className="h-11 w-full rounded-none" />
          {Array.from({ length: 4 }).map((__, j) => <Skeleton key={j} className="mx-3 my-3 h-5" />)}
        </div>
      ))}
    </div>
  );
}
