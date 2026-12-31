"use client";

import { memo, type ReactNode } from "react";
import { CornerLeftUp, OctagonAlert } from "lucide-react";
import { StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { ComponentChipList, DueChip, ItemKey, LabelChipList, PointsChip, PriorityChip, SubtaskRing } from "@/components/common/chips";
import { UserAvatar } from "@/components/common/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { FormBadge } from "@/components/forms/fill-fields";
import { PendingDot, pendingProps } from "@/components/common/pending";
import { fxRef } from "@/components/feedback/celebrate";
import { useUpdateItem } from "@/components/items/hooks";
import { AssigneePicker } from "@/components/items/pickers";
import type { Card, ComponentMeta, LabelMeta, PersonMini, StatusMeta, TypeMeta } from "./types";

export type CardLookups = {
  types: Map<string, TypeMeta>;
  labels: Map<string, LabelMeta>;
  /** Not given on combined boards. */
  components?: Map<string, ComponentMeta>;
  people: Map<string, PersonMini>;
  statuses: Map<string, StatusMeta>;
};

function Tip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export { PointsChip, DueChip, SubtaskRing };

export function LabelDots({ ids, labels, max = 3 }: { ids: string[]; labels: Map<string, LabelMeta>; max?: number }) {
  const list = ids.map((id) => labels.get(id)).filter(Boolean) as LabelMeta[];
  return <LabelChipList labels={list} max={max} />;
}

export function CardComponents({ ids, components, max = 2 }: { ids: string[] | undefined; components: Map<string, ComponentMeta> | undefined; max?: number }) {
  return <ComponentChipList components={(ids ?? []).flatMap((id) => components?.get(id) ?? [])} max={max} />;
}

/** Board card: key and priority, title, labels, then a footer with dates, points and the person. */
export const BoardCard = memo(function BoardCard({
  card,
  lookups,
  dragging,
  overlay,
  showStatus,
  pending,
  assigneeProjectKey,
  meta,
}: {
  card: Card;
  lookups: CardLookups;
  dragging?: boolean;
  overlay?: boolean;
  showStatus?: boolean;
  /** Its move/change is still being saved. */
  pending?: boolean;
  assigneeProjectKey?: string;
  /** An extra row under the key (combined boards: project and the ticket's own status). */
  meta?: ReactNode;
}) {
  const type = lookups.types.get(card.type_id);
  const person = card.assignee_id ? lookups.people.get(card.assignee_id) : undefined;
  const done = card.category === "done";
  const status = lookups.statuses.get(card.status_id);
  return (
    <div
      ref={overlay ? undefined : fxRef(card.id)}
      {...pendingProps(pending)}
      className={cn(
        "group/card relative flex flex-col gap-2 rounded-xl border border-border/90 bg-card p-3.5 text-left shadow-(--card-shadow) transition-[box-shadow,border-color,opacity,translate] duration-150",
        "hover:-translate-y-px hover:border-foreground/12 hover:shadow-(--card-shadow-hover)",
        dragging && "opacity-40",
        overlay && "rotate-[1.5deg] cursor-grabbing border-foreground/20 shadow-xl",
        card.is_blocked && "border-l-2 border-l-destructive/70",
        pending && !dragging && "opacity-70",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {showStatus && status ? <StatusIcon category={status.category} color={status.color} className="size-3.5" /> : null}
        <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} />
        <ItemKey done={done}>{card.key}</ItemKey>
        <PendingDot show={pending} />
        {card.is_blocked ? (
          <Tip label="Blocked">
            <span className="tint inline-flex items-center gap-0.5 rounded px-1 text-3xs font-semibold uppercase [--tint:var(--destructive)]">
              <OctagonAlert className="size-3" /> Blocked
            </span>
          </Tip>
        ) : null}
        {card.form_id ? <FormBadge className="h-4 px-1 text-3xs" /> : null}
        <span className="ml-auto">
          <PriorityChip priority={card.priority} id={card.priority_id} />
        </span>
      </div>
      {meta}
      {card.parent ? (
        <Tip label={`Parent: ${card.parent.key} ${card.parent.title}`}>
          <p className="-mb-1 flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
            <CornerLeftUp className="size-3 shrink-0" aria-hidden />
            <span className="sr-only">Parent: </span>
            <span className="shrink-0 font-mono">{card.parent.key}</span>
            <span className="truncate">{card.parent.title}</span>
          </p>
        </Tip>
      ) : null}
      <p data-fx-title className={cn("line-clamp-2 text-ui font-medium leading-snug text-foreground", done && "text-muted-foreground")}>{card.title}</p>
      {card.labels.length || (lookups.components && card.components?.length) ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <CardComponents ids={card.components} components={lookups.components} />
          <LabelDots ids={card.labels} labels={lookups.labels} max={3} />
        </div>
      ) : null}
      <div className="mt-0.5 flex items-center gap-1.5 border-t border-border/70 pt-2.5">
        <DueChip due={card.due_date} done={done} />
        <PointsChip points={card.story_points} />
        <SubtaskRing done={card.children_done} total={card.children} />
        <span className="ml-auto">
          {assigneeProjectKey ? (
            <CardAssignee
              card={card}
              projectKey={assigneeProjectKey}
              disabled={pending || dragging}
              name={person?.display_name ?? "Unassigned"}
            />
          ) : person ? (
            <Tip label={person.display_name}>
              <span><UserAvatar user={person} size="xs" /></span>
            </Tip>
          ) : (
            <UserAvatar user={null} size="xs" />
          )}
        </span>
      </div>
    </div>
  );
});

function CardAssignee({ card, projectKey, disabled, name }: { card: Card; projectKey: string; disabled?: boolean; name: string }) {
  const update = useUpdateItem();
  return (
    <span
      className="inline-flex"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <AssigneePicker
        value={card.assignee_id}
        onChange={(assignee_id) => {
          if (assignee_id === card.assignee_id || update.isPending) return;
          const { id, version, key } = card;
          update.mutate({ item: { id, key, version, project_key: projectKey, assignee_id: card.assignee_id }, patch: { assignee_id } });
        }}
        ariaLabel={`Assignee: ${name}`}
        variant="icon"
        align="end"
        disabled={disabled || update.isPending}
        pending={update.isPending}
      />
    </span>
  );
}
