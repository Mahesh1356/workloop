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

export function CardGrid({ count = 6, className, cardClassName }: { count?: number; className?: string; cardClassName?: string }) {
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

export function Rows({ count = 8, className, rowClassName }: { count?: number; className?: string; rowClassName?: string }) {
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
        <div className="w-full space-y-5 px-4 py-4 md:px-6 md:py-6">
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
      <div className="w-full space-y-5 px-4 py-4 md:px-6 md:py-6">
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
      <div className="w-full px-4 py-4 md:px-6 md:py-6">
        <InboxRowsSkeleton />
      </div>
    </LoadingRegion>
  );
}

