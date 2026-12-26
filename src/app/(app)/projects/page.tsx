"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "@/components/app/link";
import { Archive, ChevronRight, FolderKanban, Globe, LayoutGrid, List, Lock, Plus, Search, Trash2, Users } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { groupByShortcuts, useShortcuts } from "@/components/app/shell/shortcuts";
import { StarButton } from "@/components/common/star-button";
import { ListGroup, RecentIcon, StarredIcon } from "@/components/common/list-group";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { UserAvatar } from "@/components/common/user-avatar";
import { ProjectBadge } from "@/components/projects/pickers";
import { RestoreButton } from "@/components/projects/restore-button";
import { useProjectsOverview, type ProjectOverviewRow } from "@/components/projects/hooks";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CardGridSkeleton } from "@/components/app/skeletons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMe } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";

const VIEW_KEY = "wl:projects:view";
const viewStore = {
  subscribe: (cb: () => void) => {
    window.addEventListener("storage", cb);
    window.addEventListener("wl:projects:view", cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener("wl:projects:view", cb);
    };
  },
  get: () => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"),
  set: (v: string) => {
    localStorage.setItem(VIEW_KEY, v);
    window.dispatchEvent(new Event("wl:projects:view"));
  },
};

export default function ProjectsPage() {
  useCrumbs([{ label: "Projects" }]);
  const { data: me } = useMe();
  const { data, isPending, error } = useProjectsOverview();
  const create = useCreateDialogs();
  const [q, setQ] = useState("");
  const view = useSyncExternalStore(viewStore.subscribe, viewStore.get, () => "grid");
  const canCreate = me?.user.workspace_role !== "guest";
  const { data: shortcuts } = useShortcuts();

  const { active, archived, trashed } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = (data ?? []).filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.key.toLowerCase().includes(needle));
    return {
      active: rows.filter((p) => !p.deleted_at && !p.archived_at),
      archived: rows.filter((p) => !p.deleted_at && p.archived_at),
      trashed: rows.filter((p) => p.deleted_at),
    };
  }, [data, q]);

  return (
    <>
      <PageHeader
        icon={<PageIcon icon={FolderKanban} />}
        title="Projects"
        description="Every project you can see in this workspace"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => create.open("project")}>
              <Plus /> New project
            </Button>
          ) : null
        }
      />
      <PageBody className="space-y-6">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects" className="h-8 pl-8" aria-label="Search projects" />
          </div>
          <ToggleGroup className="ml-auto shrink-0" type="single" size="sm" variant="outline" value={view} onValueChange={(v) => v && viewStore.set(v)} aria-label="Layout">
            <ToggleGroupItem value="grid" aria-label="Grid"><LayoutGrid /></ToggleGroupItem>
            <ToggleGroupItem value="list" aria-label="List"><List /></ToggleGroupItem>
          </ToggleGroup>
        </div>

        {isPending ? (
          <CardGridSkeleton count={6} />
        ) : error && !data ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : data && data.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><FolderKanban /></EmptyMedia>
              <EmptyTitle>No projects yet</EmptyTitle>
              <EmptyDescription>
                {canCreate ? "Create a project for a team or product. You can pick Scrum or Kanban and change it later." : "You haven't been added to any project yet. Ask a workspace admin to invite you."}
              </EmptyDescription>
            </EmptyHeader>
            {canCreate ? (
              <EmptyContent>
                <Button onClick={() => create.open("project")}><Plus /> Create your first project</Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <>
            {active.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{q ? `No projects match “${q}”.` : "No active projects."}</p>
            ) : (
              <Grouped rows={active} view={view} searching={!!q.trim()} shortcuts={shortcuts} />
            )}

            {archived.length ? (
              <Section icon={<Archive />} title="Archived" count={archived.length}>
                <ProjectTable rows={archived} muted />
              </Section>
            ) : null}
            {trashed.length ? (
              <Section icon={<Trash2 />} title="Trash" count={trashed.length} hint="Projects are deleted for good 30 days after they were trashed.">
                <ProjectTable rows={trashed} muted />
              </Section>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}

/** Starred, then recently opened, then everything else (one flat list while searching). */
function Grouped({ rows, view, searching, shortcuts }: { rows: ProjectOverviewRow[]; view: string; searching: boolean; shortcuts: ReturnType<typeof useShortcuts>["data"] }) {
  const g = groupByShortcuts(rows, "project", (p) => p.id, shortcuts, 3);
  const show = (list: ProjectOverviewRow[]) =>
    view === "grid" ? (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => <ProjectCard key={p.id} p={p} starred={g.isStarred(p.id)} />)}</div>
    ) : (
      <ProjectTable rows={list} isStarred={g.isStarred} />
    );
  if (searching || (!g.starred.length && !g.recent.length)) return show(rows);
  return (
    <div className="space-y-8">
      {g.starred.length ? <ListGroup title="Starred" count={g.starred.length} icon={<StarredIcon />}>{show(g.starred)}</ListGroup> : null}
      {g.recent.length ? <ListGroup title="Recently opened" icon={<RecentIcon />}>{show(g.recent)}</ListGroup> : null}
      {g.rest.length ? <ListGroup title="All other projects" count={g.rest.length}>{show(g.rest)}</ListGroup> : null}
    </div>
  );
}

function Section({ icon, title, count, hint, children }: { icon: React.ReactNode; title: string; count: number; hint?: string; children: React.ReactNode }) {
  return (
    <Collapsible className="space-y-3">
      <CollapsibleTrigger className="group flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground [&>svg]:size-4">
        <ChevronRight className="transition-transform group-data-[state=open]:rotate-90" />
        {icon}
        {title}
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{count}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2">
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

function MethodBadge({ method }: { method: "scrum" | "kanban" }) {
  return (
    <Badge variant="outline" className="h-5 rounded-md px-1.5 text-2xs font-medium text-muted-foreground capitalize">
      {method}
    </Badge>
  );
}

function VisibilityIcon({ visibility }: { visibility: "private" | "workspace" }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="text-muted-foreground">{visibility === "private" ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}</span>
      </TooltipTrigger>
      <TooltipContent>{visibility === "private" ? "Private: only added people and teams" : "Visible to the whole workspace"}</TooltipContent>
    </Tooltip>
  );
}

function ProjectCard({ p, starred }: { p: ProjectOverviewRow; starred: boolean }) {
  const pct = p.total_count ? Math.round((p.done_count / p.total_count) * 100) : 0;
  return (
    <Link
      href={`/p/${p.key}`}
      className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-px hover:border-foreground/15 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-[0.07] transition-opacity group-hover:opacity-[0.12]" style={{ background: `linear-gradient(180deg, ${p.color ?? "#71717A"}, transparent)` }} />
      <div className="relative flex items-start gap-3">
        <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold">{p.name}</h3>
            <VisibilityIcon visibility={p.visibility} />
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">{p.key}</span>
            <span>·</span>
            <MethodBadge method={p.method} />
          </div>
        </div>
        <StarButton kind="project" id={p.id} name={p.name} starred={starred} className="-mt-1 -mr-1" />
      </div>
      <p className="relative line-clamp-2 min-h-[2.5rem] text-ui leading-5 text-muted-foreground">{p.description || "No description"}</p>
      <div className="relative space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            <span className="font-medium text-foreground tabular-nums">{p.open_count}</span> open
          </span>
          <span className="text-muted-foreground tabular-nums">{pct}% done</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: p.color ?? "var(--primary)" }} />
        </div>
      </div>
      <div className="relative flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <UserAvatar user={p.lead_id ? { user_id: p.lead_id, display_name: p.lead_name, avatar_path: p.lead_avatar } : null} size="xs" />
          <span className="truncate">{p.lead_name ?? "No lead"}</span>
        </span>
        <span className="flex items-center gap-1"><Users className="size-3.5" />{p.member_count}</span>
      </div>
    </Link>
  );
}

function ProjectTable({ rows, muted, isStarred }: { rows: ProjectOverviewRow[]; muted?: boolean; isStarred?: (id: string) => boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <div className="min-w-[640px] divide-y">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem_8rem_5rem_7rem_6rem] items-center gap-3 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
          <span>Name</span><span>Method</span><span>Lead</span><span className="text-right">Open</span><span>Updated</span><span />
        </div>
        {rows.map((p) => (
          <div key={p.id} className={cn("group grid grid-cols-[minmax(0,1fr)_6rem_8rem_5rem_7rem_6rem] items-center gap-3 px-3 py-2 text-sm hover:bg-accent/40", muted && "text-muted-foreground")}>
            <Link href={`/p/${p.key}`} className="flex min-w-0 items-center gap-2.5">
              <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="sm" className={muted ? "opacity-70" : undefined} />
              <span className="truncate font-medium text-foreground">{p.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
              <VisibilityIcon visibility={p.visibility} />
            </Link>
            <span><MethodBadge method={p.method} /></span>
            <span className="flex min-w-0 items-center gap-1.5 text-xs">
              <UserAvatar user={p.lead_id ? { user_id: p.lead_id, display_name: p.lead_name, avatar_path: p.lead_avatar } : null} size="xs" />
              <span className="truncate">{p.lead_name ?? "—"}</span>
            </span>
            <span className="text-right tabular-nums">{p.open_count}</span>
            <span className="text-xs text-muted-foreground">{relativeTime(p.deleted_at ?? p.archived_at ?? p.updated_at)}</span>
            <span className="flex justify-end">
              {(p.deleted_at || p.archived_at) && p.my_role === "admin" ? <RestoreButton projectKey={p.key} trashed={!!p.deleted_at} /> : null}
              {isStarred ? <StarButton kind="project" id={p.id} name={p.name} starred={isStarred(p.id)} /> : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
