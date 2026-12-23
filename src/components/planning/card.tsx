"use client";

import { memo, type ReactNode } from "react";
import { OctagonAlert } from "lucide-react";
import { DynamicIcon, StatusIcon } from "@/components/common/item-meta";
import { DueChip, ItemKey, LabelChipList, PointsChip, PriorityChip, SubtaskRing } from "@/components/common/chips";
import { UserAvatar } from "@/components/common/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PendingDot, pendingProps } from "@/components/common/pending";
import { fxRef } from "@/components/feedback/celebrate";
import type { Card, LabelMeta, PersonMini, StatusMeta, TypeMeta } from "./types";

export type CardLookups = {
  types: Map<string, TypeMeta>;
  labels: Map<string, LabelMeta>;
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

/** Board card (Plane-like): key + type, title, then a row of compact properties. */
export const BoardCard = memo(function BoardCard({
  card,
  lookups,
  dragging,
  overlay,
  showStatus,
  pending,
}: {
  card: Card;
  lookups: CardLookups;
  dragging?: boolean;
  overlay?: boolean;
  showStatus?: boolean;
  /** Its move/change is still being saved. */
  pending?: boolean;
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
        "group/card relative flex flex-col gap-2 rounded-lg border bg-card p-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[box-shadow,border-color,opacity]",
        "hover:border-foreground/15 hover:shadow-md",
        dragging && "opacity-40",
        overlay && "rotate-[1.5deg] cursor-grabbing border-primary/40 shadow-xl ring-1 ring-primary/20",
        card.is_blocked && "border-l-2 border-l-red-500",
        pending && !dragging && "opacity-70",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {showStatus && status ? <StatusIcon category={status.category} color={status.color} className="size-3.5" /> : null}
        <DynamicIcon name={type?.icon} color={type?.color} className="size-3.5" />
        <ItemKey done={done}>{card.key}</ItemKey>
        <PendingDot show={pending} />
        {card.is_blocked ? (
          <Tip label="Blocked">
            <span className="inline-flex items-center gap-0.5 rounded bg-red-500/10 px-1 text-[10px] font-semibold uppercase text-red-600 dark:text-red-400">
              <OctagonAlert className="size-3" /> Blocked
            </span>
          </Tip>
        ) : null}
        <span className="ml-auto">
          {person ? (
            <Tip label={person.display_name}>
              <span><UserAvatar user={person} size="xs" /></span>
            </Tip>
          ) : (
            <UserAvatar user={null} size="xs" />
          )}
        </span>
      </div>
      <p data-fx-title className={cn("line-clamp-2 text-[13px] font-medium leading-snug text-foreground", done && "text-muted-foreground")}>{card.title}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityChip priority={card.priority} />
        <PointsChip points={card.story_points} />
        <DueChip due={card.due_date} done={done} />
        <SubtaskRing done={card.children_done} total={card.children} />
        <LabelDots ids={card.labels} labels={lookups.labels} max={2} />
      </div>
    </div>
  );
});
