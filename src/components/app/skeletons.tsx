import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Shimmer placeholders for every screen, shaped like the screen they stand in for.
 *
 * The same pieces are used in three places, so the hand-over is seamless:
 * - `loading.tsx` files (Next.js shows them while a route segment loads),
 * - the instant switch on a click (`routeSkeleton()`, see nav-pending.tsx),
 * - each view's own "data still loading" state.
 *
 * Plain components with no hooks, so they render on the server and in the browser.
 */

// ---------------------------------------------------------------------------------------------- shared pieces

/** Wraps a placeholder so screen readers hear "Loading" once instead of nothing. */
export function LoadingRegion({ children, className, label = "Loading" }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" data-loading-skeleton="" className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {children}
    </div>
  );
}

/** Mirrors `PageHeader`: icon, title, description and an optional action on the right. */
export function PageHeaderSkeleton({ action = true, toolbar, wideAction }: { action?: boolean; toolbar?: ReactNode; wideAction?: boolean }) {
  return (
    <div className="flex shrink-0 flex-col gap-4 px-4 pt-5 pb-3 md:px-6 md:pt-7 md:pb-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-3.5 w-56 max-w-[60vw]" />
          </div>
        </div>
        {action ? <Skeleton className={cn("h-8 rounded-md", wideAction ? "w-56" : "w-28")} /> : null}
      </div>
      {toolbar}
    </div>
  );
}

/** A filters row like the board, list and timeline toolbars. */
export function ToolbarSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Skeleton className="h-8 w-48 rounded-md" />
      <Skeleton className="hidden h-8 w-20 rounded-md sm:block" />
      <Skeleton className="hidden h-8 w-20 rounded-md sm:block" />
      <Skeleton className="hidden h-8 w-24 rounded-md md:block" />
      <div className="flex-1" />
      <Skeleton className="h-8 w-20 rounded-md" />
    </div>
  );
}

function CardGrid({ count = 6, className, cardClassName }: { count?: number; className?: string; cardClassName?: string }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn("space-y-3 rounded-xl border bg-card p-4", cardClassName)}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <div className="flex items-center gap-2 pt-2">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="size-5 rounded-full" />
            <div className="flex-1" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Rows({ count = 8, className, rowClassName }: { count?: number; className?: string; rowClassName?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} className={cn("h-11 w-full rounded-lg", rowClassName)} />)}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- app frame

/** First load of the signed-in app: the menu, the top bar and an empty page, all shimmering. */
export function AppFrameSkeleton() {
  return (
    <div className="flex min-h-svh w-full bg-sidebar" role="status" aria-label="Loading Workloop" aria-busy="true" data-loading-skeleton="">
      <div data-sidebar="sidebar" className="hidden w-64 shrink-0 flex-col gap-5 px-4 py-4 md:flex">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-8 rounded-lg" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
        <Skeleton className="h-8 w-full rounded-md" />
        <div className="space-y-2.5">
          {[70, 60, 50].map((w, i) => <Skeleton key={i} className="h-5" style={{ width: `${w}%` }} />)}
        </div>
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-3 w-16" />
          {[75, 65, 80, 55].map((w, i) => <Skeleton key={i} className="h-5" style={{ width: `${w}%` }} />)}
        </div>
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-3 w-12" />
          {[60, 70].map((w, i) => <Skeleton key={i} className="h-5" style={{ width: `${w}%` }} />)}
        </div>
        <div className="mt-auto flex items-center gap-2.5">
          <Skeleton className="size-8 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col bg-background md:my-2 md:mr-2 md:rounded-xl md:border">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4">
          <Skeleton className="size-6 rounded-md" />
          <Skeleton className="h-4 w-32" />
          <div className="flex-1" />
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
        <PageHeaderSkeleton action={false} />
        <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-4 md:px-6 md:py-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[86px] rounded-xl" />)}
          </div>
          <Rows count={6} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- top-level pages

export function MyWorkSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton action={false} />
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-4 md:px-6 md:py-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[86px] rounded-xl" />)}
          </div>
          <Rows count={6} />
        </div>
        <div className="hidden space-y-3 lg:block">
          <Skeleton className="h-4 w-28" />
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
        </div>
      </div>
    </LoadingRegion>
  );
}

export function DashboardSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton wideAction />
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-4 md:px-6 md:py-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
        <Skeleton className="h-44 w-full rounded-xl" />
        <div className="grid gap-5 xl:grid-cols-5">
          <Skeleton className="h-72 rounded-xl xl:col-span-3" />
          <Skeleton className="h-72 rounded-xl xl:col-span-2" />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function InboxRowsSkeleton() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-start gap-3 rounded-xl border p-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5" style={{ width: `${55 + ((i * 13) % 35)}%` }} />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </div>
  );
}

export function InboxSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton wideAction />
      <div className="mx-auto w-full max-w-3xl px-4 py-4 md:px-6 md:py-6">
        <InboxRowsSkeleton />
      </div>
    </LoadingRegion>
  );
}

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

export { CardGrid as CardGridSkeleton };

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
          <div key={i} className="w-[85vw] max-w-[320px] shrink-0 space-y-2 rounded-xl bg-column p-3 sm:w-72 lg:w-auto lg:flex-[1_0_16rem]">
            <Skeleton className="h-5 w-24" />
            {Array.from({ length: 3 - (i % 2) }, (__, j) => (
              <div key={j} className="space-y-2.5 rounded-lg border bg-card p-3">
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
      <div className="mx-auto w-full max-w-6xl space-y-4 px-3 py-4 md:px-6">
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

export function MilestonesSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto w-full max-w-6xl space-y-3 px-3 py-4 md:px-6">
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-40" />
          <div className="flex-1" />
          <Skeleton className="h-8 w-32 rounded-md" />
        </div>
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
      </div>
    </LoadingRegion>
  );
}

export function StatCardsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[94px] rounded-xl md:h-[102px]" />)}
    </div>
  );
}

export function ProjectOverviewSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-4 md:px-6 md:py-6">
        <div className="flex items-start gap-4">
          <Skeleton className="size-14 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-80 max-w-full" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
        </div>
        <StatCardsSkeleton />
        <div className="grid gap-5 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** App cards (Integrations tab, Settings › AI connection and Chat apps): logo, name, status, text, badges, button. */
export function AppCardGridSkeleton({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-3", className)} role="status" aria-label="Loading" aria-busy="true" data-loading-skeleton="">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col rounded-xl border bg-card p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-1.5 pt-0.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <div className="mt-3 flex gap-1">
            <Skeleton className="h-5 w-14 rounded-md" />
            <Skeleton className="h-5 w-16 rounded-md" />
          </div>
          <Skeleton className="mt-3 ml-auto h-8 w-20 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function IntegrationsSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6 md:py-6">
        <div className="flex items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-80 max-w-[60vw]" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-12 w-24 rounded-lg" />
            <Skeleton className="h-12 w-24 rounded-lg" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[48, 72, 56, 52, 72, 84, 96].map((w, i) => <Skeleton key={i} className="h-7 rounded-full" style={{ width: w }} />)}
        </div>
        <AppCardGridSkeleton />
      </div>
    </LoadingRegion>
  );
}

export function ProjectSettingsSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6 md:py-6">
        <Skeleton className="h-6 w-48" />
        <div className="flex gap-1.5">
          {[72, 80, 64, 76, 84].map((w, i) => <Skeleton key={i} className="h-8 rounded-md" style={{ width: w }} />)}
        </div>
        <SectionCardSkeleton rows={5} />
      </div>
    </LoadingRegion>
  );
}

/** A ticket: header bar, title and text on the left, properties on the right. */
export function ItemDetailSkeleton({ mode = "page", closeButton }: { mode?: "sheet" | "page"; closeButton?: ReactNode }) {
  return (
    <div className="flex h-full flex-col @container" role="status" aria-label="Loading ticket" aria-busy="true" data-loading-skeleton="">
      <div className="flex h-12 items-center gap-2 border-b px-4">
        <Skeleton className="h-4 w-40" />
        <div className="flex-1" />
        {closeButton}
      </div>
      <div className={cn("grid flex-1 grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_300px]", mode === "page" && "min-h-[60vh]")}>
        <div className="space-y-4 px-4 py-6 @lg:px-8">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="mt-8 h-24 w-full" />
        </div>
        <div className="hidden space-y-3 border-l p-4 @3xl:block">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-6 flex-1" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- docs

/** The page tree in a docs space. */
export function TreeSkeleton() {
  return (
    <div className="space-y-2 p-3" role="status" aria-label="Loading pages" aria-busy="true" data-loading-skeleton="">
      <div className="flex items-center gap-2">
        <Skeleton className="size-7 rounded-md" />
        <Skeleton className="h-4 w-32" />
      </div>
      {[70, 55, 80, 45, 62].map((w, i) => (
        <Skeleton key={i} className="h-5" style={{ width: `${w}%`, marginLeft: i % 2 ? 16 : 0 }} />
      ))}
    </div>
  );
}

export function SpaceHomeSkeleton() {
  return (
    <LoadingRegion>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-5 pt-14 md:px-12">
        <Skeleton className="size-12 rounded-xl" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-3 pt-6 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      </div>
    </LoadingRegion>
  );
}

export function DocSkeleton() {
  return (
    <LoadingRegion>
      <div className="flex h-12 items-center justify-end gap-2 border-b px-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-16" />
      </div>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-5 pt-14 md:px-12">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <div className="space-y-2.5 pt-6">
          {[95, 88, 92, 60, 80, 70].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}
        </div>
      </div>
    </LoadingRegion>
  );
}

/** A docs space with its page tree on the left. */
export function SpaceFrameSkeleton({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-muted/50 md:flex lg:w-72">
        <TreeSkeleton />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children ?? <SpaceHomeSkeleton />}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- forms

export function FormEditorSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton wideAction toolbar={<div className="flex gap-1.5">{[84, 92, 72].map((w, i) => <Skeleton key={i} className="h-8 rounded-md" style={{ width: w }} />)}</div>} />
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 md:px-6 md:py-6">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

/** Rows of form responses (the Responses tab). */
export function ResponseRowsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="divide-y rounded-xl border" role="status" aria-label="Loading responses" aria-busy="true" data-loading-skeleton="">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-3.5 w-8" />
          <Skeleton className="h-3.5" style={{ width: `${30 + ((i * 19) % 35)}%` }} />
          <div className="flex-1" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

/** A form response in the side panel. */
export function ResponseDetailSkeleton() {
  return (
    <div className="space-y-5 p-4" role="status" aria-label="Loading response" aria-busy="true" data-loading-skeleton="">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-4" style={{ width: `${50 + ((i * 17) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- settings

/** A bordered settings section with label/field rows. */
export function SectionCardSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-xl border bg-card">
      <div className="space-y-1.5 border-b px-4 py-3 md:px-5">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="space-y-4 px-4 py-4 md:px-5">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:items-center sm:gap-6">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Mirrors `SettingsPage`: title, description, then section cards. */
export function SettingsPageSkeleton() {
  return (
    <LoadingRegion className="flex-none">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 md:px-6 md:py-8">
        <div className="mb-6 space-y-2 border-b pb-5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="space-y-6">
          <SectionCardSkeleton rows={4} />
          <SectionCardSkeleton rows={2} />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Settings with its left menu, for a click into Settings from elsewhere. */
export function SettingsFrameSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="hidden w-56 shrink-0 space-y-2 border-r px-3 py-5 md:block">
        <Skeleton className="mx-2 mb-3 h-3 w-20" />
        {Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="mx-2 h-5" style={{ width: `${55 + ((i * 23) % 35)}%` }} />)}
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <SettingsPageSkeleton />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- routing

/** Where a path sits, so a click can show the right placeholder before the server answers. */
export type RouteFrame =
  | { kind: "project"; key: string; view: string }
  | { kind: "item"; key: string }
  | { kind: "settings" }
  | { kind: "space"; spaceId: string; docId?: string }
  | { kind: "form" }
  | { kind: "page"; page: string };

export function routeFrame(pathname: string): RouteFrame | null {
  const parts = pathname.split("?")[0]!.split("#")[0]!.split("/").filter(Boolean);
  const [a, b, c, d] = parts;
  if (!a) return null;
  if (a === "p" && b) {
    if (c === "items" && d) return { kind: "item", key: b.toUpperCase() };
    return { kind: "project", key: b.toUpperCase(), view: c ?? "" };
  }
  if (a === "settings") return { kind: "settings" };
  if (a === "docs" && b) return { kind: "space", spaceId: b, docId: c };
  if (a === "forms" && b) return { kind: "form" };
  if (["my-work", "dashboard", "inbox", "projects", "docs", "forms"].includes(a) && !b) return { kind: "page", page: a };
  return null;
}

/** The placeholder for a project view (inside the project frame). */
export function projectViewSkeleton(view: string): ReactNode {
  switch (view) {
    case "board":
      return <BoardSkeleton />;
    case "list":
      return <ListSkeleton />;
    case "timeline":
      return <TimelineSkeleton />;
    case "workload":
      return <WorkloadSkeleton />;
    case "backlog":
      return <BacklogSkeleton />;
    case "sprints":
      return <SprintsSkeleton />;
    case "milestones":
      return <MilestonesSkeleton />;
    case "integrations":
      return <IntegrationsSkeleton />;
    case "settings":
      return <ProjectSettingsSkeleton />;
    case "items":
      return <ItemDetailSkeleton />;
    default:
      return <ProjectOverviewSkeleton />;
  }
}

/** The whole-page placeholder for a path (used when a click leaves the current section). */
export function routeSkeleton(pathname: string): ReactNode {
  const f = routeFrame(pathname);
  if (!f) return null;
  switch (f.kind) {
    case "project":
      return (
        <div className="flex min-h-0 flex-1 flex-col">
          <ProjectHeaderSkeleton />
          {projectViewSkeleton(f.view)}
        </div>
      );
    case "item":
      return (
        <div className="flex min-h-0 flex-1 flex-col">
          <ProjectHeaderSkeleton />
          <ItemDetailSkeleton />
        </div>
      );
    case "settings":
      return <SettingsFrameSkeleton />;
    case "space":
      return <SpaceFrameSkeleton>{f.docId ? <DocSkeleton /> : <SpaceHomeSkeleton />}</SpaceFrameSkeleton>;
    case "form":
      return <FormEditorSkeleton />;
    case "page":
      switch (f.page) {
        case "my-work":
          return <MyWorkSkeleton />;
        case "dashboard":
          return <DashboardSkeleton />;
        case "inbox":
          return <InboxSkeleton />;
        case "docs":
        case "forms":
          return <OverviewGridSkeleton search={false} count={3} />;
        default:
          return <OverviewGridSkeleton />;
      }
  }
}
