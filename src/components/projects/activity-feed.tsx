"use client";

import { useMemo, useState } from "react";
import { ClipRows } from "@/components/dashboard/fit-rows";
import { History } from "lucide-react";
import Link from "@/components/app/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ActorAvatar } from "@/components/common/user-avatar";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePeople } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { describeActivity, makeLookup } from "./activity";
import { useProjectActivity, type ActivityRow, type ProjectDetail } from "./hooks";

/** How many activities the Overview card shows on its own; a taller card shows more, up to CARD_FETCH. */
const CARD_ROWS = 10;
const CARD_FETCH = 40;
/** How many the side panel loads at a time. */
const PANEL_PAGE = 30;

/** The Overview's "Recent activity" card: the latest 10, and Show more for the full history in a side panel. */
export function ActivityFeed({ detail }: { detail: ProjectDetail }) {
  const { data, isPending } = useProjectActivity(detail.project.key, CARD_FETCH);
  const [open, setOpen] = useState(false);
  const first = data?.pages[0];
  const rows = first?.activity ?? [];
  return (
    <Card className="min-h-0 gap-4 py-4 md:py-5">
      <CardHeader className="px-4 md:px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <History className="size-4 text-muted-foreground" /> Recent activity
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col px-4 md:px-5">
        {isPending ? (
          <ActivitySkeleton rows={5} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing has happened here yet.</p>
        ) : (
          <ClipRows
            base={CARD_ROWS}
            after={(hidden) => (hidden || first?.next ? (
              <Button variant="ghost" size="sm" className="mt-3 w-full" onClick={() => setOpen(true)}>
                Show more
              </Button>
            ) : null)}
          >
            <ActivityList rows={rows} detail={detail} />
          </ClipRows>
        )}
      </CardContent>
      <ActivityPanel detail={detail} open={open} onOpenChange={setOpen} />
    </Card>
  );
}

/** The project's full activity in a side panel, a page at a time. */
function ActivityPanel({ detail, open, onOpenChange }: { detail: ProjectDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md" data-testid="activity-panel">
        <SheetHeader className="border-b p-4 pr-10">
          <SheetTitle className="flex items-center gap-2">
            <History className="size-4 text-muted-foreground" /> Activity
          </SheetTitle>
          <SheetDescription>Everything that happened in {detail.project.name}, newest first.</SheetDescription>
        </SheetHeader>
        {/* Mounted only while open, so the full history loads when someone asks for it. */}
        {open ? <PanelBody detail={detail} onOpenTicket={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function PanelBody({ detail, onOpenTicket }: { detail: ProjectDetail; onOpenTicket: () => void }) {
  const { data, isPending, fetchNextPage, hasNextPage, isFetchingNextPage } = useProjectActivity(detail.project.key, PANEL_PAGE);
  const rows = data?.pages.flatMap((p) => p.activity) ?? [];
  return (
    <div className="p-4">
      {isPending ? (
        <ActivitySkeleton rows={8} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has happened here yet.</p>
      ) : (
        <ActivityList rows={rows} detail={detail} onOpenTicket={onOpenTicket} />
      )}
      {hasNextPage ? (
        <Button variant="outline" size="sm" className="mt-4 w-full" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? "Loading…" : "Show more"}
        </Button>
      ) : rows.length > 0 ? (
        <p className="mt-4 text-center text-xs text-muted-foreground">That&apos;s everything.</p>
      ) : null}
    </div>
  );
}

function ActivitySkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-8" />
      ))}
    </div>
  );
}

/** A timeline of activities. A ticket opens in its side panel; it is a real link, so it also opens in a new tab. */
function ActivityList({ rows, detail, onOpenTicket }: { rows: ActivityRow[]; detail: ProjectDetail; onOpenTicket?: () => void }) {
  const key = detail.project.key;
  const { data: people = [] } = usePeople();
  const sheet = useItemSheet();
  const lookup = useMemo(() => makeLookup(detail, people), [detail, people]);
  return (
    <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-border">
      {rows.map((a) => {
        const d = describeActivity(a, lookup);
        return (
          <li key={a.id} data-fit-row className="relative flex gap-3 text-sm">
            <ActorAvatar actor={a.actor_id ? { user_id: a.actor_id, display_name: a.actor_name, avatar_path: a.actor_avatar } : null} size="sm" className="ring-4 ring-card" />
            <div className="min-w-0 flex-1 leading-6">
              <span className="font-medium">{a.actor_name ?? "Workloop"}</span> <span className="text-muted-foreground">{d.text}</span>{" "}
              {d.itemKey && a.item_number ? (
                // An inline link (not a button), so a long title wraps under the key, left-aligned.
                <Link
                  href={`/p/${key}/items/${a.item_number}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    onOpenTicket?.();
                    sheet.open(key, a.item_number!);
                  }}
                  className="font-medium break-words hover:underline"
                >
                  <span className="font-mono text-xs text-muted-foreground">{d.itemKey}</span> {d.itemTitle}
                </Link>
              ) : null}
              <div className="text-xs text-muted-foreground" title={new Date(a.created_at).toLocaleString()}>
                {relativeTime(a.created_at)}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
