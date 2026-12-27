"use client";

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { get } from "@/lib/client/api";
import { formatPlainDate } from "@/lib/shared/dates";
import { TONE_COLOR } from "@/lib/shared/progress-tone";
import { formatWorkMinutes, workTimeSummary } from "@/lib/shared/work-time";
import { cn } from "@/lib/utils";

export type WorkTime = { minutes: number; started_at: string | null; done_at: string | null; in_progress: boolean; time_zone: string; estimate_hours: number | null };

export const workTimeKey = (id: string) => ["work-time", id] as const;

/** WL-24: a ticket's automatic working time. Refreshes every minute while it's in progress. */
export function useWorkTime(itemId: string, statusKey?: string) {
  return useQuery({
    queryKey: [...workTimeKey(itemId), statusKey ?? ""],
    queryFn: ({ signal }) => get<WorkTime>(`/items/${itemId}/work-time`, signal),
    refetchInterval: (q) => (q.state.data?.in_progress ? 60_000 : false),
  });
}

/**
 * Time tracking in the ticket panel: working time spent in progress, worked out from the
 * status history (9:00–17:00 on weekdays, the assignee's time zone, skipping time off),
 * against the Hours estimate.
 */
export function TimeTrackingBlock({ itemId, statusKey, estimateHours }: { itemId: string; statusKey: string; estimateHours: number | null }) {
  const { data, isPending } = useWorkTime(itemId, statusKey);
  const minutes = data?.minutes ?? 0;
  const s = workTimeSummary(minutes, estimateHours ?? data?.estimate_hours);
  const color = s.over ? TONE_COLOR.red : s.pct == null ? "var(--muted-foreground)" : s.pct >= 80 ? TONE_COLOR.yellow : TONE_COLOR.blue;

  return (
    <section className="mt-3 border-t pt-3" aria-label="Time tracking" data-testid="time-tracking">
      <div className="flex items-center justify-between px-2 pb-1.5">
        <h3 className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Time tracking</h3>
        {data?.in_progress ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 animate-pulse rounded-full" style={{ background: TONE_COLOR.blue }} /> Counting
          </span>
        ) : null}
      </div>
      {isPending ? (
        <div className="space-y-1.5 px-2 py-1"><Skeleton className="h-1.5 w-full" /><Skeleton className="h-4 w-40" /></div>
      ) : !data?.started_at ? (
        <p className="px-2 text-xs text-muted-foreground">Starts counting when the ticket moves to In progress.</p>
      ) : (
        <div className="space-y-1.5 px-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Working time against the estimate" aria-valuenow={s.pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
            <div className={cn("h-full rounded-full", s.pct == null && "opacity-40")} style={{ width: `${s.pct ?? (minutes ? 100 : 0)}%`, background: color }} />
          </div>
          <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums" data-testid="time-summary">
            <span><span className="font-medium text-foreground">{formatWorkMinutes(minutes)}</span> in progress</span>
            {s.estimate ? (s.over ? <span className="text-destructive">{formatWorkMinutes(s.over)} over</span> : <span>{formatWorkMinutes(s.left ?? 0)} left</span>) : null}
            <span>{s.estimate ? `of ${formatWorkMinutes(s.estimate)} estimate` : "No hours estimate"}</span>
          </p>
          <p className="text-2xs text-muted-foreground">
            Started {formatPlainDate(data.started_at.slice(0, 10))}
            {data.done_at ? ` · done ${formatPlainDate(data.done_at.slice(0, 10))}` : ""} · working hours 9–17, weekdays ({data.time_zone})
          </p>
        </div>
      )}
    </section>
  );
}
