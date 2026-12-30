import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { LoadingRegion } from "./app";
import { SectionCardSkeleton } from "./routes";

export function MilestonesSkeleton() {
  return (
    <LoadingRegion>
      <div className="w-full space-y-3 px-3 py-4 md:px-6">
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
      <div className="w-full space-y-6 px-4 py-4 md:px-6 md:py-6">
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
      <div className="w-full space-y-4 px-4 py-4 md:px-6 md:py-6">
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
      <div className="w-full space-y-4 px-4 py-4 md:px-6 md:py-6">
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

