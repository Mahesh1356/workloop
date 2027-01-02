"use client";

import { useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { toast } from "sonner";
import { ChevronDown, Columns3, Settings2, Star, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BoardSkeleton } from "@/components/app/skeletons";
import { ViewHeader } from "@/components/common/page";
import { ProjectIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePendingSet } from "@/components/common/pending";
import { signalItem } from "@/components/feedback/celebrate";
import { BoardCard as Card, type CardLookups } from "@/components/planning/card";
import { QuickFilters, activeFilterCount } from "@/components/planning/filters";
import { errorText, moveItem } from "@/components/planning/hooks";
import { emptyFilters, type BoardFilters } from "@/components/planning/types";
import { useShortcuts, useToggleStar } from "@/components/app/shell/shortcuts";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { ApiClientError } from "@/lib/client/api";
import { boardColumns, columnOf, targetStatus, type BoardColumn } from "@/lib/shared/combined-board";
import { cn } from "@/lib/utils";
import { bk, useCombinedBoard } from "./hooks";
import { BoardSettings } from "./board-settings";
import type { BoardCard, BoardProject, BoardStatus, CombinedBoardData } from "./types";

type Lane = { id: string; name: string; icon?: React.ReactNode };

/** Quick filters on the cards already loaded (types and labels match by name across projects). */
function applyFilters(items: BoardCard[], f: BoardFilters, data: CombinedBoardData): BoardCard[] {
  const typeName = new Map(data.types.map((t) => [t.id, t.name.toLowerCase()]));
  const labelName = new Map(data.labels.map((l) => [l.id, l.name.toLowerCase()]));
  const types = new Set(f.types.map((id) => typeName.get(id)).filter(Boolean));
  const labels = new Set(f.labels.map((id) => labelName.get(id)).filter(Boolean));
  const q = f.q.trim().toLowerCase();
  return items.filter((i) => {
    if (f.assignees.length && !f.assignees.includes(i.assignee_id ?? "none")) return false;
    if (types.size && !types.has(typeName.get(i.type_id))) return false;
    if (labels.size && !i.labels.some((l) => labels.has(labelName.get(l)))) return false;
    if (f.priorities.length && !f.priorities.includes(i.priority)) return false;
    if (f.blocked && !i.is_blocked) return false;
    if (f.fromForm && !i.form_id) return false;
    if (q && !`${i.key} ${i.title}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** One of each type or label name, for the filter menu. */
function uniqueByName<T extends { id: string; name: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = x.name.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const cellId = (lane: string, col: string) => `${lane}::${col}`;

export function CombinedBoard({ id }: { id: string }) {
  const qc = useQueryClient();
  const sheet = useItemSheet();
  const [filters, setFilters] = useState<BoardFilters>(emptyFilters);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overCell, setOverCell] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const moving = usePendingSet<string>();
  const q = useCombinedBoard(id, activeId !== null || moving.size > 0);
  const data = q.data;
  const shortcuts = useShortcuts();
  const star = useToggleStar();
  useCrumbs([{ label: "Boards", href: "/boards" }, { label: data?.board.name ?? "Board" }]);

  const lookups: CardLookups = useMemo(
    () => ({
      types: new Map((data?.types ?? []).map((t) => [t.id, t])),
      labels: new Map((data?.labels ?? []).map((l) => [l.id, l])),
      statuses: new Map((data?.statuses ?? []).map((s) => [s.id, s])),
      people: new Map((data?.people ?? []).map((p) => [p.user_id, p])),
    }),
    [data?.types, data?.labels, data?.statuses, data?.people],
  );
  const statusById = lookups.statuses as Map<string, BoardStatus>;
  const projectById = useMemo(() => new Map((data?.projects ?? []).map((p) => [p.id, p])), [data?.projects]);
  const columns = useMemo(() => boardColumns(data?.board.columns), [data?.board.columns]);
  const shown = useMemo(() => (data ? applyFilters(data.items, filters, data) : []), [data, filters]);

  const lanes: Lane[] = useMemo(() => {
    if (!data || data.board.swimlane === "none") return [{ id: "all", name: "" }];
    if (data.board.swimlane === "project") {
      return data.projects
        .filter((p) => shown.some((i) => i.project_id === p.id))
        .map((p) => ({ id: p.id, name: `${p.key} · ${p.name}`, icon: <ProjectIcon project={p} className="size-4" /> }));
    }
    const ids = [...new Set(shown.map((i) => i.assignee_id ?? "none"))];
    const people = new Map(data.people.map((p) => [p.user_id, p]));
    return ids
      .map((uid) => {
        const p = uid === "none" ? null : people.get(uid);
        return { id: uid, name: p?.display_name ?? "Unassigned", icon: <UserAvatar user={p ?? null} size="xs" /> };
      })
      .sort((a, b) => (a.id === "none" ? 1 : b.id === "none" ? -1 : a.name.localeCompare(b.name)));
  }, [data, shown]);

  const laneOf = (i: BoardCard) =>
    data?.board.swimlane === "project" ? i.project_id : data?.board.swimlane === "assignee" ? (i.assignee_id ?? "none") : "all";
  const cells = useMemo(() => {
    const m = new Map<string, BoardCard[]>();
    for (const i of shown) {
      const st = statusById.get(i.status_id);
      const col = st ? columnOf(st, columns) : null;
      if (!col) continue;
      const k = cellId(laneOf(i), col);
      (m.get(k) ?? m.set(k, []).get(k)!).push(i);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, columns, statusById, data?.board.swimlane]);
  const hidden = shown.filter((i) => {
    const st = statusById.get(i.status_id);
    return !st || !columnOf(st, columns);
  }).length;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] } }),
  );
  const findDrop: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args));

  /** Move a ticket to a status of its own project (from a drop or the status picker). */
  const setStatus = async (card: BoardCard, status: BoardStatus) => {
    if (card.status_id === status.id) return;
    const key = bk.one(id);
    const snapshot = qc.getQueryData<CombinedBoardData>(key);
    if (!snapshot) return;
    qc.setQueryData<CombinedBoardData>(key, {
      ...snapshot,
      items: snapshot.items.map((i) => (i.id === card.id ? { ...i, status_id: status.id, category: status.category } : i)),
    });
    try {
      const saved = await moving.run(card.id, () => moveItem(card.id, { version: card.version, status_id: status.id }));
      qc.setQueryData<CombinedBoardData>(key, (cur) =>
        cur ? { ...cur, items: cur.items.map((i) => (i.id === card.id ? { ...i, ...saved, category: status.category } : i)) } : cur,
      );
      toast.success(status.category === "done" ? `${card.key} done` : `${card.key} moved to ${status.name}`, { id: `board-move-${card.id}` });
      signalItem(card.id, status.category === "done" && card.category !== "done" ? "done" : "moved");
    } catch (err) {
      qc.setQueryData(key, snapshot);
      if (err instanceof ApiClientError && err.status === 409) {
        toast.error("This card changed while you were moving it", { id: `board-move-${card.id}`, description: "The board was refreshed. Try again." });
      } else {
        toast.error("Couldn't move the card", { id: `board-move-${card.id}`, description: errorText(err) });
      }
      void qc.invalidateQueries({ queryKey: key });
    }
  };

  /** Where a dragged card would land, and the status it would get there (null: its project has none). */
  const dropTarget = (cardId: string | null, cell: string | null) => {
    if (!cardId || !cell || !data) return null;
    const card = data.items.find((i) => i.id === cardId);
    const col = columns.find((c) => c.id === cell.split("::")[1]);
    if (!card || !col) return null;
    const from = statusById.get(card.status_id);
    if (from && columnOf(from, [col]) === col.id) return { card, col, status: from, same: true };
    return { card, col, status: targetStatus(col, card.project_id, data.statuses), same: false };
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    const t = dropTarget(String(e.active.id), e.over ? String(e.over.id) : null);
    setActiveId(null);
    setOverCell(null);
    if (!t || t.same) return;
    if (!t.status) {
      const p = projectById.get(t.card.project_id);
      toast.error(`${p?.key ?? "This project"} has no status for “${t.col.name}”`, {
        description: "Pick a status on the card instead, or add one in the project's settings.",
      });
      return;
    }
    void setStatus(t.card, t.status);
  };

  if (q.isLoading && !data) return <BoardSkeleton />;
  if (q.error && !data) {
    return (
      <Empty className="m-6 border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>Couldn&apos;t load the board</EmptyTitle>
          <EmptyDescription>{errorText(q.error)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => q.refetch()}>
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (!data) return null;

  const board = data.board;
  const starred = !!shortcuts.data?.starred.some((m) => m.kind === "board" && m.id === board.id);
  const activeCard = activeId ? data.items.find((i) => i.id === activeId) : undefined;
  const hover = dropTarget(activeId, overCell);
  const filtered = activeFilterCount(filters) > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        icon={Columns3}
        title={
          <span className="inline-flex min-w-0 items-center gap-2">
            <span className="truncate">{board.name}</span>
            <Button
              size="icon"
              variant="ghost"
              className={cn("size-7", starred ? "text-star hover:text-star" : "text-muted-foreground")}
              aria-label={starred ? `Unstar ${board.name}` : `Star ${board.name}`}
              aria-pressed={starred}
              onClick={() => star.mutate({ kind: "board", id: board.id, starred: !starred })}
            >
              <Star className={cn("size-4", starred && "fill-current")} />
            </Button>
          </span>
        }
        meta={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              {data.projects.slice(0, 6).map((p) => (
                <Tooltip key={p.id}>
                  <TooltipTrigger asChild>
                    <span>
                      <ProjectIcon project={p} className="size-4" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {p.key} · {p.name}
                  </TooltipContent>
                </Tooltip>
              ))}
              {data.projects.length > 6 ? <span>+{data.projects.length - 6}</span> : null}
            </span>
            <span className="tabular-nums">
              {data.total} tickets{data.truncated ? ` · showing the first ${data.items.length}` : ""}
            </span>
            {!board.mine && board.owner ? <span>Shared by {board.owner.display_name}</span> : null}
          </span>
        }
        actions={
          <Button size="sm" variant="outline" className="h-8" onClick={() => setSettingsOpen(true)}>
            <Settings2 className="size-3.5" /> {board.mine ? "Board settings" : "About this board"}
          </Button>
        }
      >
        <QuickFilters value={filters} onChange={setFilters} people={data.people} types={uniqueByName(data.types)} labels={uniqueByName(data.labels)} />
      </ViewHeader>

      {data.wql_error ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlert />
            </EmptyMedia>
            <EmptyTitle>This board&apos;s query doesn&apos;t work any more</EmptyTitle>
            <EmptyDescription>{data.wql_error.message}</EmptyDescription>
          </EmptyHeader>
          {board.mine ? (
            <EmptyContent>
              <Button onClick={() => setSettingsOpen(true)}>Fix the query</Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={findDrop}
          onDragStart={onDragStart}
          onDragOver={(e) => setOverCell(e.over ? String(e.over.id) : null)}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            setActiveId(null);
            setOverCell(null);
          }}
        >
          <div className="min-h-0 flex-1 overflow-auto px-4 pb-6 md:px-6" data-testid="combined-board">
            {hidden > 0 ? (
              <p className="mb-3 text-xs text-muted-foreground">
                {hidden} {hidden === 1 ? "ticket is" : "tickets are"} in statuses no column takes.{board.mine ? " Add them to a column in Board settings." : ""}
              </p>
            ) : null}
            <div
              className="grid w-full gap-3"
              // Columns share the width equally, between 360 and 480 px; past that the board scrolls sideways.
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(360px, 480px))`, minWidth: `calc(${columns.length} * 360px + ${Math.max(0, columns.length - 1)} * 0.75rem)` } as CSSProperties}
            >
              {columns.map((c) => {
                const n = lanes.reduce((t, l) => t + (cells.get(cellId(l.id, c.id))?.length ?? 0), 0);
                return (
                  <div
                    key={c.id}
                    className="flex items-center gap-2 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                    data-testid={`column-${c.name}`}
                  >
                    {c.category ? <StatusIcon category={c.category} className="size-3.5" /> : null}
                    <span className="truncate">{c.name}</span>
                    <span className="rounded-full bg-muted px-1.5 text-2xs font-medium tabular-nums">{n}</span>
                  </div>
                );
              })}
              {lanes.map((lane) => (
                <LaneRow
                  key={lane.id}
                  lane={lane}
                  showName={board.swimlane !== "none"}
                  columns={columns}
                  cells={cells}
                  lookups={lookups}
                  projects={projectById}
                  statuses={data.statuses}
                  activeId={activeId}
                  pending={moving.has}
                  hoverCell={overCell}
                  hoverOk={hover ? hover.same || !!hover.status : true}
                  onOpen={(card) => {
                    const p = projectById.get(card.project_id);
                    if (p) sheet.open(p.key, card.number);
                  }}
                  onPick={setStatus}
                />
              ))}
            </div>
            {!shown.length ? (
              <p className="py-10 text-center text-ui text-muted-foreground">
                {filtered ? "No tickets match these filters." : "No tickets match this board's query yet."}
              </p>
            ) : null}
          </div>
          <DragOverlay dropAnimation={null}>
            {activeCard ? (
              <div className="relative">
                <Card
                  card={activeCard}
                  lookups={lookups}
                  overlay
                  meta={<CardMeta card={activeCard} project={projectById.get(activeCard.project_id)} status={statusById.get(activeCard.status_id)} />}
                />
                {hover && !hover.same ? (
                  <p
                    className={cn(
                      "absolute -top-3 right-3 z-10 rounded-full border px-2.5 py-0.5 text-2xs font-semibold shadow-md",
                      hover.status ? "border-border bg-foreground text-background" : "border-destructive bg-destructive text-white",
                    )}
                    data-testid="drop-hint"
                  >
                    {hover.status ? `→ ${hover.status.name}` : `${projectById.get(activeCard.project_id)?.key ?? "This project"} has no status here`}
                  </p>
                ) : null}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
      <BoardSettings open={settingsOpen} onOpenChange={setSettingsOpen} data={data} />
    </div>
  );
}

function LaneRow({
  lane,
  showName,
  columns,
  cells,
  lookups,
  projects,
  statuses,
  activeId,
  pending,
  hoverCell,
  hoverOk,
  onOpen,
  onPick,
}: {
  lane: Lane;
  showName: boolean;
  columns: BoardColumn[];
  cells: Map<string, BoardCard[]>;
  lookups: CardLookups;
  projects: Map<string, BoardProject>;
  statuses: BoardStatus[];
  activeId: string | null;
  pending: (id: string) => boolean;
  hoverCell: string | null;
  hoverOk: boolean;
  onOpen: (c: BoardCard) => void;
  onPick: (c: BoardCard, s: BoardStatus) => void;
}) {
  return (
    <>
      {showName ? (
        <div className="col-span-full mt-2 flex items-center gap-2 border-b pb-1.5 text-ui font-medium" data-testid={`lane-${lane.name}`}>
          {lane.icon}
          <span className="truncate">{lane.name}</span>
        </div>
      ) : null}
      {columns.map((c) => {
        const id = cellId(lane.id, c.id);
        return (
          <Cell key={id} id={id} over={hoverCell === id} ok={hoverOk} label={`${c.name}${showName ? ` · ${lane.name}` : ""}`}>
            {(cells.get(id) ?? []).map((card) => (
              <DraggableCard
                key={card.id}
                card={card}
                lookups={lookups}
                project={projects.get(card.project_id)}
                statuses={statuses}
                active={activeId === card.id}
                pending={pending(card.id)}
                onOpen={onOpen}
                onPick={onPick}
              />
            ))}
          </Cell>
        );
      })}
    </>
  );
}

function Cell({ id, over, ok, label, children }: { id: string; over: boolean; ok: boolean; label: string; children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      aria-label={label}
      className={cn(
        "flex min-h-24 flex-col gap-2 rounded-xl bg-muted/50 p-2 transition-colors",
        over && (ok ? "bg-primary/8 ring-2 ring-primary/40" : "bg-destructive/8 ring-2 ring-destructive/40"),
      )}
    >
      {children}
    </div>
  );
}

function DraggableCard({
  card,
  lookups,
  project,
  statuses,
  active,
  pending,
  onOpen,
  onPick,
}: {
  card: BoardCard;
  lookups: CardLookups;
  project?: BoardProject;
  statuses: BoardStatus[];
  active: boolean;
  pending: boolean;
  onOpen: (c: BoardCard) => void;
  onPick: (c: BoardCard, s: BoardStatus) => void;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: card.id, disabled: pending });
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && !active) {
      e.preventDefault();
      onOpen(card);
      return;
    }
    listeners?.onKeyDown?.(e);
  };
  const status = lookups.statuses.get(card.status_id) as BoardStatus | undefined;
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      aria-roledescription="Draggable ticket"
      aria-label={`${card.key} ${card.title}`}
      onClick={() => onOpen(card)}
      className="cursor-pointer touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <Card
        card={card}
        lookups={lookups}
        dragging={active}
        pending={pending}
        meta={
          <CardMeta
            card={card}
            project={project}
            status={status}
            statuses={statuses.filter((s) => s.project_id === card.project_id)}
            onPick={(s) => onPick(card, s)}
          />
        }
      />
    </div>
  );
}

/** Project and the ticket's own status; the status opens a list of that project's statuses. */
function CardMeta({
  card,
  project,
  status,
  statuses,
  onPick,
}: {
  card: BoardCard;
  project?: BoardProject;
  status?: BoardStatus;
  statuses?: BoardStatus[];
  onPick?: (s: BoardStatus) => void;
}) {
  const color = status?.color ?? "var(--muted-foreground)";
  const badge = (
    <span className="tint inline-flex h-5 max-w-40 items-center gap-1 rounded-md px-1.5 text-2xs font-medium" style={{ "--tint": color } as CSSProperties}>
      {status ? <StatusIcon category={status.category} color={status.color} className="size-3" /> : null}
      <span className="truncate">{status?.name ?? "Unknown status"}</span>
      {onPick ? <ChevronDown className="size-3 shrink-0 opacity-70" /> : null}
    </span>
  );
  return (
    <div className="-mt-0.5 flex min-w-0 items-center gap-1.5">
      {project ? (
        <span className="inline-flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
          <ProjectIcon project={project} className="size-3.5" />
          <span className="truncate">{project.name}</span>
        </span>
      ) : null}
      <span className="ml-auto shrink-0">
        {onPick && statuses?.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                aria-label={`Status of ${card.key}: ${status?.name ?? "unknown"}. Change status`}
              >
                {badge}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuLabel className="text-2xs text-muted-foreground">{project?.key} statuses</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={card.status_id}
                onValueChange={(v) => {
                  const s = statuses.find((x) => x.id === v);
                  if (s) onPick(s);
                }}
              >
                {statuses.map((s) => (
                  <DropdownMenuRadioItem key={s.id} value={s.id} className="gap-2">
                    <StatusIcon category={s.category} color={s.color} className="size-3.5" />
                    {s.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          badge
        )}
      </span>
    </div>
  );
}
