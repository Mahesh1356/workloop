import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CardGrid, LoadingRegion, PageHeaderSkeleton, ToolbarSkeleton } from "./app";

/** Projects, Docs and Forms overviews: header, a search row and a grid of cards. */
export function OverviewGridSkeleton({ search = true, count = 6 }: { search?: boolean; count?: number }) {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <div className="flex-1 space-y-6 px-4 py-4 md:px-6 md:py-6">
        {search ? (
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-full max-w-sm rounded-md" />
            <Skeleton className="ml-auto h-8 w-16 rounded-md" />
          </div>
        ) : (
          <Skeleton className="h-3 w-16" />
        )}
        <CardGrid count={count} />
      </div>
    </LoadingRegion>
  );
}


// ---------------------------------------------------------------------------------------------- projects

/** The project frame's top row: badge, name and the view tabs. */
export function ProjectHeaderSkeleton() {
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-b px-3 md:px-6">
      <Skeleton className="hidden size-6 rounded-md sm:block" />
      <Skeleton className="hidden h-4 w-24 sm:block" />
      <span className="hidden h-5 w-px shrink-0 bg-border sm:block" />
      {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-4 shrink-0" style={{ width: [64, 48, 36, 60, 64, 54, 60][i] }} />)}
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <LoadingRegion>
      <div className="space-y-3 border-b px-4 py-3 md:px-6">
        <Skeleton className="h-7 w-48" />
        <ToolbarSkeleton />
      </div>
      <div className="flex gap-3 overflow-hidden px-4 py-4 md:px-6">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="w-[85vw] max-w-[300px] shrink-0 space-y-2 rounded-xl bg-column p-3 sm:w-[300px] lg:w-auto lg:min-w-[300px] lg:max-w-[480px] lg:flex-[1_1_0]">
            <Skeleton className="h-5 w-24" />
            {Array.from({ length: 3 - (i % 2) }, (__, j) => (
              <div key={j} className="space-y-2.5 rounded-xl border bg-card p-3">
                <Skeleton className="h-3.5 w-11/12" />
                <Skeleton className="h-3.5 w-2/3" />
                <div className="flex items-center gap-2 pt-1">
                  <Skeleton className="size-4 rounded" />
                  <Skeleton className="h-3 w-12" />
                  <div className="flex-1" />
                  <Skeleton className="size-5 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Ticket rows (List view and other ticket tables). */
export function ListRowsSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="divide-y" role="status" aria-label="Loading" aria-busy="true" data-loading-skeleton="">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-10 items-center gap-4 px-4 md:px-6">
          <Skeleton className="size-4" />
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5" style={{ width: `${30 + ((i * 37) % 40)}%` }} />
          <div className="flex-1" />
          <Skeleton className="hidden h-5 w-20 sm:block" />
          <Skeleton className="hidden size-5 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

/**
 * Loading rows inside a real table: the table and its header stay, and each
 * cell shimmers where its value will be. The first cell is the wide one
 * (key and title). `hidden` gives a cell's responsive classes so the shimmer
 * hides with its column.
 */
export function TableRowsSkeleton({ columns, rows = 10, hidden = [], firstClassName = "pl-4 md:pl-6", cellClassName = "h-10 border-b px-2" }: { columns: number; rows?: number; hidden?: string[]; firstClassName?: string; cellClassName?: string }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} data-loading-skeleton="">
          {Array.from({ length: columns }, (_, c) => (
            <td key={c} className={cn(cellClassName, "align-middle", c === 0 && firstClassName, hidden[c])}>
              {c === 0 ? (
                <span className="flex items-center gap-2">
                  <Skeleton className="h-3.5 w-14 shrink-0" />
                  <Skeleton className="h-3.5" style={{ width: `${35 + ((r * 37) % 45)}%` }} />
                </span>
              ) : (
                <Skeleton className="h-3.5" style={{ width: `${50 + ((r * 13 + c * 29) % 40)}%` }} />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Loading rows for a list of tickets: status dot, key, title and avatar where they will be. */
export function TicketRowsSkeleton({ rows = 5, className, rowClassName = "py-2" }: { rows?: number; className?: string; rowClassName?: string }) {
  return (
    <ul className={cn("divide-y", className)} role="status" aria-label="Loading" aria-busy="true" data-loading-skeleton="">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={cn("flex items-center gap-2", rowClassName)}>
          <Skeleton className="size-3.5 shrink-0 rounded-full" />
          <Skeleton className="h-3.5 w-14 shrink-0" />
          <Skeleton className="h-3.5" style={{ width: `${35 + ((i * 37) % 40)}%` }} />
          <span className="flex-1" />
          <Skeleton className="size-5 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

export function ListSkeleton() {
  return (
    <LoadingRegion>
      <div className="border-b px-4 py-3 md:px-6">
        <ToolbarSkeleton />
      </div>
      <ListRowsSkeleton />
    </LoadingRegion>
  );
}

/** Timeline bars only (the view keeps its own toolbar). */
export function TimelineBarsSkeleton() {
  return (
    <div className="space-y-2 p-4 md:p-6" role="status" aria-label="Loading" aria-busy="true" data-loading-skeleton="">
      <Skeleton className="h-16 w-full" />
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-8" style={{ width: `${40 + ((i * 17) % 50)}%`, marginLeft: `${(i * 9) % 30}%` }} />)}
    </div>
  );
}

export function TimelineSkeleton() {
  return (
    <LoadingRegion>
      <div className="border-b px-4 py-3 md:px-6">
        <ToolbarSkeleton />
      </div>
      <TimelineBarsSkeleton />
    </LoadingRegion>
  );
}

/** Workload grid only (the view keeps its own toolbar). */
export function WorkloadGridSkeleton() {
  return (
    <div className="space-y-2 p-4 md:p-6" role="status" aria-label="Loading" aria-busy="true" data-loading-skeleton="">
      <Skeleton className="h-12 w-full" />
      {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}
    </div>
  );
}

export function WorkloadSkeleton() {
  return (
    <LoadingRegion>
      <div className="border-b px-4 py-3 md:px-6">
        <ToolbarSkeleton />
      </div>
      <WorkloadGridSkeleton />
    </LoadingRegion>
  );
}

export function BacklogSkeleton() {
  return (
    <LoadingRegion>
      <div className="w-full space-y-4 px-3 py-4 md:px-6">
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-40" />
          <div className="flex-1" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border">
            <div className="flex h-11 items-center gap-3 border-b bg-muted/40 px-3">
              <Skeleton className="size-4" />
              <Skeleton className="h-4 w-32" />
              <div className="flex-1" />
              <Skeleton className="h-6 w-24 rounded-md" />
            </div>
            {Array.from({ length: 4 }, (__, j) => (
              <div key={j} className="flex items-center gap-3 px-3 py-2.5">
                <Skeleton className="size-4" />
                <Skeleton className="h-3.5 w-12" />
                <Skeleton className="h-3.5" style={{ width: `${30 + ((j * 23) % 35)}%` }} />
                <div className="flex-1" />
                <Skeleton className="size-5 rounded-full" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function SprintsSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto grid w-full max-w-7xl gap-4 px-3 py-4 md:px-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          <Skeleton className="h-7 w-40" />
          {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

