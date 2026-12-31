"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingDot, pendingProps } from "@/components/common/pending";
import { CalendarRange, Check, CheckCircle2, ChevronRight, GripVertical, MoreHorizontal, Pencil, Play, Target, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, ItemKey } from "@/components/common/chips";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PriorityIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { cn } from "@/lib/utils";
import { DueChip, CardComponents, LabelDots, PointsChip, type CardLookups } from "../card";
import { errorText, useDeleteSprint } from "../hooks";
import { CompleteSprintDialog, SprintFormDialog, StartSprintDialog } from "../sprint-dialogs";
import { type BacklogSprint, type Card } from "../types";
import { pct, sprintRange, sprintTimeLeft } from "../utils";
import { Progress } from "@/components/ui/progress";
import { cid } from "./view";

export type RowProps = {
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

export function SprintBox({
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
            {active ? <Badge className="tint h-5 border px-1.5 text-2xs [--tint:var(--status-done)]">Active</Badge> : null}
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
                <Progress className="w-24" value={fill} color={over ? "var(--destructive)" : undefined} />
              ) : null}
              <span className={cn("text-xs tabular-nums text-muted-foreground", over && "font-medium text-destructive")}>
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

export function ListBox({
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
          "overflow-hidden rounded-xl border bg-card shadow-(--card-shadow) transition-colors",
          highlight && "border-foreground/15",
          isOver && "border-foreground/30 ring-2 ring-foreground/5",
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

export function SortableRow({ card, ...p }: RowProps & { card: Card }) {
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
      // dnd-kit makes the row a "button", but the row holds its own buttons (checkbox, pickers):
      // a group keeps it draggable by keyboard without nesting controls (WL-42).
      role="group"
      onKeyDown={onKeyDown}
      aria-roledescription="Draggable ticket"
      aria-label={`${card.key} ${card.title}`}
      className="outline-none focus-visible:bg-accent/60"
    >
      <Row card={card} {...p} dragging={p.activeId === card.id} />
    </div>
  );
}

export function Row({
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
        "group/row flex cursor-pointer items-center gap-2 bg-card px-2 py-2 text-ui transition-[background-color,opacity] select-none hover:bg-accent/50 sm:px-3",
        saving && !dragging && "opacity-70",
        isSel && "bg-primary/[0.06] hover:bg-primary/[0.09]",
        dragging && "opacity-40",
        overlay && "rounded-lg border border-foreground/20 shadow-xl",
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
      <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} />
      <ItemKey done={done} className="truncate sm:w-20">{card.key}</ItemKey>
      <span className={cn("min-w-0 flex-1 truncate font-medium", done && "text-muted-foreground")}>{card.title}</span>
      <PendingDot show={saving} />
      {card.is_blocked ? <TriangleAlert className="size-3.5 shrink-0 text-destructive" aria-label="Blocked" /> : null}
      <span className="hidden lg:inline-flex"><CardComponents ids={card.components} components={lookups.components} max={1} /></span>
      <span className="hidden md:inline-flex"><LabelDots ids={card.labels} labels={lookups.labels} max={2} /></span>
      {showStatus && status ? <Chip className="hidden bg-transparent font-normal lg:inline-flex">{status.name}</Chip> : null}
      <span className="hidden sm:inline-flex"><DueChip due={card.due_date} done={done} /></span>
      {card.priority !== "none" ? <PriorityIcon priority={card.priority} id={card.priority_id} className="size-3.5" /> : null}
      <PointsChip points={card.story_points} className={card.story_points == null ? "" : undefined} />
      <UserAvatar user={person ?? null} size="xs" />
    </div>
  );
}

