import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSkeleton, InboxSkeleton, LoadingRegion, MyWorkSkeleton, PageHeaderSkeleton } from "./app";
import { BacklogSkeleton, BoardSkeleton, ListSkeleton, OverviewGridSkeleton, ProjectHeaderSkeleton, SprintsSkeleton, TicketRowsSkeleton, TimelineSkeleton, WorkloadSkeleton } from "./project";
import { DocSkeleton, IntegrationsSkeleton, ItemDetailSkeleton, MilestonesSkeleton, ProjectOverviewSkeleton, ProjectSettingsSkeleton, SpaceFrameSkeleton, SpaceHomeSkeleton } from "./pages";

export function FormEditorSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton wideAction toolbar={<div className="flex gap-1.5">{[84, 92, 72].map((w, i) => <Skeleton key={i} className="h-8 rounded-md" style={{ width: w }} />)}</div>} />
      <div className="w-full space-y-4 px-4 py-4 md:px-6 md:py-6">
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
      <div className="w-full px-4 py-6 md:px-6 md:py-8">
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
  | { kind: "board" }
  | { kind: "page"; page: string };

export function routeFrame(pathname: string): RouteFrame | null {
  const parts = pathname.split("?")[0]!.split("#")[0]!.split("/").filter(Boolean);
  const [a, b, c, d] = parts;
  if (!a) return null;
  if (a === "p" && b) {
    if (c === "items" && d) return { kind: "item", key: b.toUpperCase() };
    return { kind: "project", key: b.toUpperCase(), view: c === "automations" && d ? "flow" : c ?? "" };
  }
  if (a === "settings") return { kind: "settings" };
  if (a === "docs" && b) return { kind: "space", spaceId: b, docId: c };
  if (a === "forms" && b) return { kind: "form" };
  if (a === "boards" && b) return { kind: "board" };
  if (["my-work", "dashboard", "inbox", "projects", "docs", "forms", "boards", "search"].includes(a) && !b) return { kind: "page", page: a };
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
    case "automations":
      return <AutomationsSkeleton />;
    case "flow":
      return <FlowBuilderSkeleton />;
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
    case "board":
      return <CombinedBoardSkeleton />;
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
        case "search":
          return <SearchSkeleton />;
        default:
          return <OverviewGridSkeleton />;
      }
  }
}

/** A combined board: its title and filters, then columns of cards. */
export function CombinedBoardSkeleton() {
  return (
    <LoadingRegion label="Loading board" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b px-4 py-3 md:px-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="ml-auto h-8 w-24" />
      </div>
      <BoardSkeleton />
    </LoadingRegion>
  );
}

/** Advanced search: the query box, then rows of tickets. */
export function SearchSkeleton() {
  return (
    <LoadingRegion label="Loading search" className="flex min-h-0 flex-1 flex-col">
      <PageHeaderSkeleton action={false} />
      <div className="space-y-3 px-4 md:px-6">
        <Skeleton className="h-10 w-full rounded-lg" />
        <TicketRowsSkeleton />
      </div>
    </LoadingRegion>
  );
}

/** A project's Automations list: filters, then a row for each flow. */
export function AutomationsSkeleton() {
  return (
    <LoadingRegion label="Loading automations" className="space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="ml-auto h-8 w-28" />
      </div>
      <div className="divide-y rounded-xl border">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 p-3">
            <Skeleton className="size-9 rounded-lg" />
            <div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-32" /></div>
            <Skeleton className="h-5 w-9 rounded-full" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** The flow builder: its top bar, then the dotted canvas with a few step cards. */
export function FlowBuilderSkeleton() {
  return (
    <LoadingRegion label="Loading flow" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b px-4 py-2.5">
        <Skeleton className="h-6 w-52" />
        <Skeleton className="ml-auto h-8 w-24" />
      </div>
      <div className="flex flex-1 flex-col items-center gap-6 bg-muted/40 pt-14">
        <Skeleton className="h-9 w-40 rounded-full" />
        <Skeleton className="h-16 w-56 rounded-xl" />
        <Skeleton className="h-16 w-56 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}
