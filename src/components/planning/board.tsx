"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "@/components/app/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  MeasuringStrategy,
  TouchSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { CalendarRange, CheckCircle2, Columns3, Kanban, ListTodo, Plus, Target, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { usePendingSet } from "@/components/common/pending";
import { BoardSkeleton } from "@/components/app/skeletons";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusIcon } from "@/components/common/item-meta";
import { ViewHeader } from "@/components/common/page";
import { useItemSheet } from "@/components/items/item-sheet";
import { STATUS_CATEGORIES } from "@/components/projects/constants";
import { signalItem } from "@/components/feedback/celebrate";
import { ApiClientError } from "@/lib/client/api";
import { rankBetween } from "@/lib/shared/rank";
import { cn } from "@/lib/utils";
import { progressColor, timeUsedPct } from "@/lib/shared/progress-tone";
import { BoardCard, type CardLookups } from "./card";
import { QuickFilters, activeFilterCount } from "./filters";
import { errorText, moveItem, pk, useBoard, useQuickAdd, type MoveBody } from "./hooks";
import { CompleteSprintDialog } from "./sprint-dialogs";
import { NewBoardDialog } from "@/components/boards/new-board-dialog";
import { canEdit, emptyFilters, type BoardData, type BoardFilters, type Card, type StatusMeta } from "./types";
import { byId, pct, sprintRange, sprintTimeLeft } from "./utils";

type Columns = Record<string, string[]>;

function group(items: Card[], statuses: StatusMeta[]): Columns {
  const cols: Columns = Object.fromEntries(statuses.map((s) => [s.id, [] as string[]]));
  for (const it of items) (cols[it.status_id] ??= []).push(it.id);
  return cols;
}

function findColumn(cols: Columns, id: string): string | undefined {
  if (id in cols) return id;
  return Object.keys(cols).find((k) => cols[k]!.includes(id));
}

export function BoardView({ projectKey }: { projectKey: string }) {
  const qc = useQueryClient();
  const sheet = useItemSheet();
  const [sprint, setSprint] = useState("active");
  const [filters, setFilters] = useState<BoardFilters>(emptyFilters);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [local, setLocal] = useState<Columns | null>(null);
  const [pending, setPending] = useState(0);
  const moving = usePendingSet<string>();
  const trackMove = moving.run;
  const [completeOpen, setCompleteOpen] = useState(false);
  const [newBoard, setNewBoard] = useState(false);
  const startCol = useRef<string | null>(null);
  // The column the card started in, for highlighting where it's going.
  const [originCol, setOriginCol] = useState<string | null>(null);
  const lastOver = useRef<string | null>(null);

  const board = useBoard(projectKey, sprint, filters, activeId !== null || pending > 0);
  const data = board.data;
  const project = data?.project;
  const editable = canEdit(project?.my_role);
  const queryKey = pk.board(projectKey, sprint, filters);

  const lookups: CardLookups = useMemo(
    () => ({
      types: byId(data?.types),
      labels: byId(data?.labels),
      statuses: byId(data?.statuses),
      people: new Map((data?.people ?? []).map((p) => [p.user_id, p])),
    }),
    [data?.types, data?.labels, data?.statuses, data?.people],
  );
  const itemsById = useMemo(() => byId(data?.items), [data?.items]);
  // The API returns saved positions. Keep that order within each Workflow group.
  const statuses = useMemo(
    () => STATUS_CATEGORIES.flatMap((category) => (data?.statuses ?? []).filter((status) => status.category === category)),
    [data?.statuses],
  );
  const grouped = useMemo(() => group(data?.items ?? [], statuses), [data?.items, statuses]);
  const columns = local ?? grouped;
  // Read by the drop finder during a drag, which runs outside rendering.
  const columnsRef = useRef<Columns>(columns);
  useEffect(() => {
    columnsRef.current = columns;
  }, [columns]);

  /**
   * Where a dragged card would land. The whole column under the pointer is the
   * target (header and "Add ticket" too); inside it, the nearest card decides
   * the spot. Columns don't steal the card at their edges, and an empty column
   * takes it anywhere inside. Keyboard dragging (no pointer) falls back to
   * overlapping boxes.
   */
  const findDrop: CollisionDetection = useCallback((args) => {
    const cols = columnsRef.current;
    const hits = args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
    if (!hits.length) return lastOver.current ? [{ id: lastOver.current }] : [];
    const card = hits.find((h) => !(String(h.id) in cols));
    let overId = String((card ?? hits[0]!).id);
    if (!card && overId in cols) {
      const ids = cols[overId] ?? [];
      if (ids.length) {
        const near = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => ids.includes(String(c.id))) });
        if (near[0]) overId = String(near[0].id);
      }
    }
    lastOver.current = overId;
    return [{ id: overId }];
  }, []);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const commitMove = useCallback(
    async (id: string, statusId: string, beforeId: string | null, afterId: string | null) => {
      const snapshot = qc.getQueryData<BoardData>(queryKey);
      if (!snapshot) return;
      const item = snapshot.items.find((i) => i.id === id);
      if (!item) return;
      const status = snapshot.statuses.find((s) => s.id === statusId);
      const before = beforeId ? snapshot.items.find((i) => i.id === beforeId) : undefined;
      const after = afterId ? snapshot.items.find((i) => i.id === afterId) : undefined;
      let rank = item.rank;
      try {
        if (before || after) rank = rankBetween(before?.rank ?? null, after?.rank ?? null);
      } catch {
        /* the server computes the real rank */
      }
      // Optimistic: put the card right after its new upper neighbour (or before the lower one).
      const moved: Card = { ...item, status_id: statusId, category: status?.category ?? item.category, rank };
      const rest = snapshot.items.filter((i) => i.id !== id);
      let at = rest.length;
      if (before) at = rest.findIndex((i) => i.id === before.id) + 1;
      else if (after) at = rest.findIndex((i) => i.id === after.id);
      rest.splice(Math.max(0, at), 0, moved);
      const counts = { ...snapshot.status_counts };
      if (item.status_id !== statusId) {
        counts[item.status_id] = Math.max(0, (counts[item.status_id] ?? 1) - 1);
        counts[statusId] = (counts[statusId] ?? 0) + 1;
      }
      qc.setQueryData<BoardData>(queryKey, { ...snapshot, items: rest, status_counts: counts });

      const body: MoveBody = { version: item.version };
      if (item.status_id !== statusId) body.status_id = statusId;
      if (beforeId) body.rank_before_id = beforeId;
      if (afterId) body.rank_after_id = afterId;
      setPending((n) => n + 1);
      try {
        const saved = await trackMove(id, () => moveItem(id, body));
        qc.setQueryData<BoardData>(queryKey, (cur) =>
          cur ? { ...cur, items: cur.items.map((i) => (i.id === id ? { ...i, ...saved, category: status?.category ?? i.category } : i)) } : cur,
        );
        if (item.status_id !== statusId && status) {
          // One toast per card, updated in place if it is moved again.
          toast.success(status.category === "done" ? `${item.key} done` : `${item.key} moved to ${status.name}`, { id: `board-move-${id}` });
        }
        signalItem(id, item.status_id !== statusId && status?.category === "done" && item.category !== "done" ? "done" : "moved");
      } catch (err) {
        qc.setQueryData<BoardData>(queryKey, snapshot);
        if (err instanceof ApiClientError && err.status === 409) {
          toast.error("This card changed while you were moving it", { id: `board-move-${id}`, description: "The board was refreshed. Try again." });
        } else {
          toast.error("Couldn't move the card", { id: `board-move-${id}`, description: errorText(err) });
        }
        void qc.invalidateQueries({ queryKey: pk.boardPrefix(projectKey) });
      } finally {
        setPending((n) => n - 1);
        void qc.invalidateQueries({ queryKey: pk.backlog(projectKey) });
      }
    },
    [qc, queryKey, projectKey, trackMove],
  );

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id);
    setActiveId(id);
    setLocal(grouped);
    startCol.current = findColumn(grouped, id) ?? null;
    setOriginCol(startCol.current);
    lastOver.current = null;
  };

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) return;
    setLocal((cols) => {
      if (!cols) return cols;
      const from = findColumn(cols, String(active.id));
      const to = findColumn(cols, String(over.id));
      if (!from || !to || from === to) return cols;
      const fromList = cols[from]!.filter((x) => x !== active.id);
      const toList = [...cols[to]!];
      const overIndex = toList.indexOf(String(over.id));
      const below = over.rect && active.rect.current.translated ? active.rect.current.translated.top > over.rect.top + over.rect.height / 2 : false;
      const index = overIndex >= 0 ? overIndex + (below ? 1 : 0) : toList.length;
      toList.splice(index, 0, String(active.id));
      return { ...cols, [from]: fromList, [to]: toList };
    });
  };

  const reset = () => {
    setActiveId(null);
    setLocal(null);
    startCol.current = null;
    setOriginCol(null);
    lastOver.current = null;
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    const id = String(active.id);
    const cols = local;
    const origin = startCol.current;
    if (!over || !cols || !data || !origin) return reset();
    const col = findColumn(cols, id);
    if (!col) return reset();
    let list = cols[col]!;
    const overId = String(over.id);
    if (overId !== col && list.includes(overId)) {
      list = arrayMove(list, list.indexOf(id), list.indexOf(overId));
    }
    const index = list.indexOf(id);
    const originalIndex = grouped[origin]!.indexOf(id);
    if (col === origin && index === originalIndex) return reset();

    const beforeId = index > 0 ? list[index - 1]! : null;
    const afterId = index < list.length - 1 ? list[index + 1]! : null;
    void commitMove(id, col, beforeId, afterId);
    reset();
  };


  if (board.isLoading && !data) return <BoardSkeleton />;
  if (board.error && !data) {
    return (
      <Empty className="m-6 border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>Couldn&apos;t load the board</EmptyTitle>
          <EmptyDescription>{errorText(board.error)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button variant="outline" onClick={() => board.refetch()}>Try again</Button></EmptyContent>
      </Empty>
    );
  }
  if (!data || !project) return null;

  const scrum = project.method === "scrum";
  const activeCard = activeId ? itemsById.get(activeId) : undefined;
  const filtered = activeFilterCount(filters) > 0;
  const shownSprint = data.sprint;
  const defaultType = data.types.find((t) => t.level === "standard" && !t.hidden && t.name.toLowerCase() === "task") ?? data.types.find((t) => t.level === "standard" && !t.hidden);

  return (
    <div className="flex min-h-0 flex-1 flex-col md:overflow-y-auto">
      <ViewHeader
        icon={Kanban}
        title="Board"
        meta={
          <>
          {scrum ? (
            <Select value={sprint} onValueChange={setSprint}>
              <SelectTrigger size="sm" className="h-8 w-auto min-w-40 max-w-64 text-ui" aria-label="Sprint">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active sprint{data.active_sprint ? ` · ${data.active_sprint.name}` : ""}</SelectItem>
                <SelectItem value="all">All open tickets</SelectItem>
                <SelectItem value="backlog">Backlog (no sprint)</SelectItem>
                {data.sprints.filter((s) => s.state !== "active").length ? <SelectSeparator /> : null}
                {data.sprints.some((s) => s.state === "planned") ? (
                  <SelectGroup>
                    <SelectLabel>Planned</SelectLabel>
                    {data.sprints.filter((s) => s.state === "planned").map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectGroup>
                ) : null}
                {data.sprints.some((s) => s.state === "closed") ? (
                  <SelectGroup>
                    <SelectLabel>Completed</SelectLabel>
                    {data.sprints.filter((s) => s.state === "closed").map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectGroup>
                ) : null}
              </SelectContent>
            </Select>
          ) : null}
          {shownSprint ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><CalendarRange className="size-3.5" />{sprintRange(shownSprint)}</span>
              {shownSprint.state === "active" ? <span className="font-medium text-foreground/80">{sprintTimeLeft(shownSprint)}</span> : null}
              {shownSprint.goal ? <span className="hidden max-w-80 items-center gap-1 truncate lg:inline-flex"><Target className="size-3.5 shrink-0" /><span className="truncate">{shownSprint.goal}</span></span> : null}
              <span className="inline-flex items-center gap-2">
                <Progress value={pct(shownSprint.points_done, shownSprint.points_total)} className="h-1.5 w-20" color={progressColor(pct(shownSprint.points_done, shownSprint.points_total), { timeUsedPct: shownSprint.state === "active" ? timeUsedPct(shownSprint.start_at, shownSprint.end_at) : null })} />
                <span className="tabular-nums">{shownSprint.points_done}/{shownSprint.points_total} pts</span>
              </span>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground tabular-nums">
              {data.totals.count} tickets · {data.totals.points_done}/{data.totals.points_total} pts done
            </span>
          )}
          </>
        }
        actions={
          <>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setNewBoard(true)}>
              <Columns3 className="size-3.5" /> Combined board
            </Button>
            {shownSprint?.state === "active" && editable ? (
              <Button size="sm" variant="outline" className="h-8" onClick={() => setCompleteOpen(true)}>
                <CheckCircle2 className="size-3.5" /> Complete sprint
              </Button>
            ) : null}
          </>
        }
      >
        <QuickFilters value={filters} onChange={setFilters} people={data.people} types={data.types} labels={data.labels} />
      </ViewHeader>

      {data.scope === "none" ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ListTodo /></EmptyMedia>
            <EmptyTitle>No sprint is running</EmptyTitle>
            <EmptyDescription>Plan a sprint from the backlog and start it. Its tickets show up here as cards you can drag across the board.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button asChild><Link href={`/p/${project.key}/backlog`}>Open backlog</Link></Button>
            <Button variant="outline" onClick={() => setSprint("all")}>Show all tickets</Button>
          </EmptyContent>
        </Empty>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={findDrop}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={reset}>
          <div className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 py-4 md:min-h-[1232px] md:snap-none md:px-6">
            {statuses.map((s) => (
              <BoardColumn
                key={s.id}
                projectKey={project.key}
                status={s}
                ids={columns[s.id] ?? []}
                itemsById={itemsById}
                lookups={lookups}
                activeId={activeId}
                target={!!activeId && s.id !== originCol && (columns[s.id] ?? []).includes(activeId)}
                count={filtered ? (data.status_counts[s.id] ?? 0) : (columns[s.id]?.length ?? 0)}
                editable={editable}
                onOpen={(c) => sheet.open(project.key, c.number)}
                isMoving={moving.has}
                quickAdd={
                  editable && defaultType
                    ? { projectKey: project.key, statusId: s.id, typeId: defaultType.id, sprintId: data.scope === "sprint" ? (shownSprint?.state !== "closed" ? shownSprint?.id ?? null : null) : null }
                    : null
                }
              />
            ))}
          </div>
          <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
            {activeCard ? <div className="w-[min(85vw,300px)] sm:w-[300px]"><BoardCard card={activeCard} lookups={lookups} overlay /></div> : null}
          </DragOverlay>
        </DndContext>
      )}

      {shownSprint?.state === "active" ? (
        <CompleteSprintDialog projectKey={project.key} sprint={shownSprint} open={completeOpen} onOpenChange={setCompleteOpen} />
      ) : null}
      <NewBoardDialog open={newBoard} onOpenChange={setNewBoard} homeProjectId={project.id} />
    </div>
  );
}

type QuickAddCfg = { projectKey: string; statusId: string; typeId: string; sprintId: string | null } | null;

function BoardColumn({
  projectKey,
  status,
  ids,
  itemsById,
  lookups,
  activeId,
  target,
  count,
  editable,
  onOpen,
  quickAdd,
  isMoving,
}: {
  projectKey: string;
  status: StatusMeta;
  ids: string[];
  itemsById: Map<string, Card>;
  lookups: CardLookups;
  activeId: string | null;
  /** The card being dragged is headed here (a different column than it came from). */
  target: boolean;
  count: number;
  editable: boolean;
  onOpen: (c: Card) => void;
  quickAdd: QuickAddCfg;
  isMoving: (id: string) => boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  const dialogs = useCreateDialogs();
  const over = status.wip_limit !== null && status.wip_limit !== undefined && count > status.wip_limit;
  const atLimit = status.wip_limit !== null && status.wip_limit !== undefined && count === status.wip_limit;
  return (
    <section
      ref={setNodeRef}
      aria-label={status.name}
      className={cn(
        // Columns share the width equally, between 300 and 480 px; past that the board scrolls sideways.
        "flex max-h-full w-[85vw] min-w-0 max-w-[300px] shrink-0 snap-start flex-col rounded-2xl border border-border/70 bg-column transition-colors sm:w-[300px] lg:w-auto lg:min-w-[300px] lg:max-w-[480px] lg:flex-[1_1_0]",
        (target || (isOver && !!activeId)) && "border-foreground/20 bg-foreground/[0.06]",
        over && "border-destructive/25",
      )}
    >
      <header className="flex h-11 items-center gap-2 px-3.5 pt-0.5">
        <StatusIcon category={status.category} color={status.color} className="size-3.5" />
        <h2 className="truncate text-sm font-medium text-foreground">{status.name}</h2>
        <span className={cn("rounded-md px-1 py-px text-xs tabular-nums text-muted-foreground", over && "bg-foreground font-semibold text-background", atLimit && "bg-foreground/[0.08] text-foreground")}>
          {count}
          {status.wip_limit !== null && status.wip_limit !== undefined ? ` / ${status.wip_limit}` : ""}
        </span>
        {over ? (
          <span className="ml-auto inline-flex items-center gap-1 text-2xs font-medium text-destructive" title="Work-in-progress limit exceeded">
            <TriangleAlert className="size-3.5" /> Over limit
          </span>
        ) : null}
        {quickAdd ? (
          <Button
            variant="ghost"
            size="icon-xs"
            className={cn("text-muted-foreground hover:text-foreground", !over && "ml-auto")}
            aria-label={`New ticket in ${status.name}`}
            title={`New ticket in ${status.name}`}
            onClick={() => dialogs.open("item", { projectKey: quickAdd.projectKey, status_id: quickAdd.statusId, ...(quickAdd.sprintId ? { sprint_id: quickAdd.sprintId } : {}) })}
          >
            <Plus />
          </Button>
        ) : null}
      </header>
      <SortableContext id={status.id} items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
          {ids.map((id) => {
            const c = itemsById.get(id);
            return c ? <SortableCard key={id} card={c} lookups={lookups} isActive={activeId === id} disabled={!editable} pending={isMoving(id)} onOpen={onOpen} projectKey={projectKey} /> : null;
          })}
          {!ids.length ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-foreground/12 py-6 text-xs text-muted-foreground">
              {editable ? "Drop cards here" : "No tickets"}
            </div>
          ) : null}
        </div>
      </SortableContext>
      {quickAdd ? <QuickAdd cfg={quickAdd} /> : null}
    </section>
  );
}

function SortableCard({ card, lookups, isActive, disabled, pending, onOpen, projectKey }: { card: Card; lookups: CardLookups; isActive: boolean; disabled: boolean; pending: boolean; onOpen: (c: Card) => void; projectKey: string }) {
  // A card whose move is still saving can't be dragged again until the server confirms it.
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: card.id, disabled: disabled || pending });
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && !isActive) {
      e.preventDefault();
      onOpen(card);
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
      role={disabled ? attributes.role : "group"}
      onKeyDown={onKeyDown}
      aria-roledescription="Draggable ticket"
      aria-label={`${card.key} ${card.title}`}
      onClick={() => onOpen(card)}
      className="cursor-pointer touch-manipulation rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[disabled=true]:cursor-pointer"
    >
      <BoardCard card={card} lookups={lookups} dragging={isActive} pending={pending} assigneeProjectKey={disabled ? undefined : projectKey} />
    </div>
  );
}

function QuickAdd({ cfg }: { cfg: NonNullable<QuickAddCfg> }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const add = useQuickAdd(cfg.projectKey);
  const submit = async () => {
    const t = title.trim();
    if (!t) return;
    try {
      const r = await add.mutateAsync({ title: t, status_id: cfg.statusId, type_id: cfg.typeId, ...(cfg.sprintId ? { sprint_id: cfg.sprintId } : {}) });
      const created = (r as { item?: { id?: string; key?: string } } | null)?.item;
      signalItem(created?.id, "created");
      toast.success(created?.key ? `${created.key} added` : "Ticket added");
      setTitle("");
    } catch (e) {
      toast.error("Couldn't create the ticket", { description: errorText(e) });
    }
  };
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-2 mb-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-ui text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <Plus className="size-3.5" /> Add ticket
      </button>
    );
  }
  return (
    <div className="mx-2 mb-2 rounded-lg border bg-card p-2 shadow-sm">
      <Textarea
        autoFocus
        value={title}
        maxLength={500}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What needs to be done?"
        className="min-h-14 resize-none border-0 p-1 text-ui shadow-none focus-visible:ring-0"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
          if (e.key === "Escape") {
            setOpen(false);
            setTitle("");
          }
        }}
      />
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-2xs text-muted-foreground">Enter to add · Esc to close</span>
        <div className="flex gap-1">
          <Button size="xs" variant="ghost" onClick={() => { setOpen(false); setTitle(""); }}>Cancel</Button>
          <PendingButton size="xs" onClick={() => void submit()} disabled={!title.trim()} pending={add.isPending}>Add</PendingButton>
        </div>
      </div>
    </div>
  );
}

