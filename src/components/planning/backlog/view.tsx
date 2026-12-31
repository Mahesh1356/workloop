"use client";

import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCorners, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { PendingButton } from "@/components/common/pending-button";
import { usePendingSet } from "@/components/common/pending";
import { ArrowRightLeft, CalendarRange, Inbox, ListTodo, Play, Plus, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ViewHeader } from "@/components/common/page";
import { BacklogSkeleton } from "@/components/app/skeletons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useItemSheet } from "@/components/items/item-sheet";
import { ApiClientError } from "@/lib/client/api";
import { type CardLookups } from "../card";
import { errorText, moveItem, pk, useBacklog, useMoveToSprint, type MoveBody } from "../hooks";
import { SprintFormDialog } from "../sprint-dialogs";
import { canEdit, type BacklogData, type Card } from "../types";
import { byId } from "../utils";
import { ListBox, Row, SprintBox } from "./rows";

export const BACKLOG = "backlog";
export const cid = (sprintId: string | null) => (sprintId ? `s:${sprintId}` : BACKLOG);
export const sprintOf = (container: string) => (container === BACKLOG ? null : container.slice(2));

export type Lists = Record<string, string[]>;

export function toLists(d: BacklogData | undefined): Lists {
  const out: Lists = {};
  for (const s of d?.sprints ?? []) out[cid(s.id)] = s.items.map((i) => i.id);
  out[BACKLOG] = (d?.backlog ?? []).map((i) => i.id);
  return out;
}

export function findList(lists: Lists, id: string) {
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
      components: byId(data?.components),
      statuses: byId(data?.statuses),
      people: new Map((data?.people ?? []).map((p) => [p.user_id, p])),
    }),
    [data?.types, data?.labels, data?.components, data?.statuses, data?.people],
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
        contained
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
          <div className="page-width flex flex-col gap-4 px-3 py-4 pb-28 md:px-6">
            {data.sprints.map((s) => (
              <SprintBox key={s.id} projectKey={projectKey} sprint={s} ids={view[cid(s.id)] ?? []} itemsById={itemsById} editable={editable} sprintDays={project.sprint_days} rowProps={rowProps} />
            ))}
            {scrum && !data.sprints.length && editable ? (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-6 text-sm text-muted-foreground transition-colors hover:border-foreground/25 hover:bg-foreground/[0.03] hover:text-foreground"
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
                      {s.state === "active" ? <Play className="size-3.5 text-status-done" /> : <CalendarRange className="size-3.5" />}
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

