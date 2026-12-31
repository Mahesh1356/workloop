"use client";

import { useMemo, useState } from "react";
import { Columns3, Lock, Plus, Search, Users } from "lucide-react";
import Link from "@/components/app/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { CardGridSkeleton } from "@/components/app/skeletons";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { ListGroup, StarredIcon } from "@/components/common/list-group";
import { StarButton } from "@/components/common/star-button";
import { ViewToggle, useViewPref } from "@/components/common/view-toggle";
import { ProjectIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { orderByShortcuts, useShortcuts } from "@/components/app/shell/shortcuts";
import { useMe, useProjects } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { useBoards } from "./hooks";
import { NewBoardDialog } from "./new-board-dialog";
import type { BoardRow } from "./types";

type ProjectLite = { id: string; key: string; name: string; icon?: string | null; color?: string | null };

/** /boards: my combined boards and those shared with me, as a list or cards (like Projects). */
export function BoardsOverview() {
  useCrumbs([{ label: "Boards" }]);
  const { data: boards, isPending, error } = useBoards();
  const { data: projects } = useProjects();
  const { data: shortcuts } = useShortcuts();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [view, setView] = useViewPref("boards");

  const { starred, mine, shared } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = (boards ?? []).filter(
      (b) => !needle || b.name.toLowerCase().includes(needle) || (b.project_keys ?? []).some((k) => k.toLowerCase().includes(needle)),
    );
    const sorted = orderByShortcuts(
      rows,
      "board",
      (b) => b.id,
      shortcuts,
      (b) => b.name,
    );
    const isStarred = (b: BoardRow) => sorted.starred.has(b.id);
    return {
      starred: sorted.starred,
      mine: sorted.list.filter((b) => b.mine && (needle || !isStarred(b))),
      shared: sorted.list.filter((b) => !b.mine && (needle || !isStarred(b))),
    };
  }, [boards, q, shortcuts]);
  const top = (boards ?? []).filter((b) => starred.has(b.id) && !q.trim()).sort((a, b) => a.name.localeCompare(b.name));

  const show = (list: BoardRow[]) =>
    view === "grid" ? (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((b) => (
          <BoardCardTile key={b.id} b={b} starred={starred.has(b.id)} projects={projects ?? []} />
        ))}
      </div>
    ) : (
      <BoardList rows={list} starred={starred} projects={projects ?? []} />
    );

  return (
    <>
      <PageHeader
        icon={<PageIcon icon={Columns3} />}
        title="Boards"
        description="Combined boards show tickets from several projects on one board"
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus /> New board
          </Button>
        }
      />
      <PageBody className="space-y-6">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search boards or project keys"
              className="h-8 pl-8"
              aria-label="Search boards"
            />
          </div>
          <ViewToggle className="ml-auto shrink-0" value={view} onChange={setView} />
        </div>

        {isPending ? (
          <CardGridSkeleton count={4} />
        ) : error && !boards ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : !boards?.length ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Columns3 />
              </EmptyMedia>
              <EmptyTitle>No boards yet</EmptyTitle>
              <EmptyDescription>Make a board for tickets from several projects, like a team that works across them.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setOpen(true)}>
                <Plus /> New board
              </Button>
            </EmptyContent>
          </Empty>
        ) : !top.length && !mine.length && !shared.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No boards match “{q}”.</p>
        ) : (
          <div className="space-y-8">
            {top.length ? (
              <ListGroup title="Starred" count={top.length} icon={<StarredIcon />}>
                {show(top)}
              </ListGroup>
            ) : null}
            {mine.length ? (
              <ListGroup title="Your boards" count={mine.length}>
                {show(mine)}
              </ListGroup>
            ) : null}
            {shared.length ? (
              <ListGroup title="Shared with you" count={shared.length}>
                {show(shared)}
              </ListGroup>
            ) : null}
          </div>
        )}
      </PageBody>
      <NewBoardDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The board's projects as chips: icon + key, with the full name on hover. */
function ProjectChips({ b, projects, max = 6 }: { b: BoardRow; projects: ProjectLite[]; max?: number }) {
  const keys = b.project_keys ?? [];
  if (!keys.length) {
    return (
      <span className="block truncate font-mono text-2xs text-muted-foreground" title={b.wql}>
        {b.wql || "All tickets you can see"}
      </span>
    );
  }
  const shown = keys.slice(0, max);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1" aria-label={`Projects: ${keys.join(", ")}`}>
      {shown.map((k) => {
        const p = projects.find((x) => x.key === k);
        return (
          <span
            key={k}
            title={p?.name ?? k}
            className="inline-flex h-5 items-center gap-1 rounded-md border bg-background px-1 pr-1.5 text-2xs font-medium text-muted-foreground"
          >
            {p ? <ProjectIcon project={p} className="size-3.5 rounded-[4px] text-[7px]" /> : null}
            <span className="font-mono">{k}</span>
          </span>
        );
      })}
      {keys.length > max ? <span className="text-2xs text-muted-foreground">+{keys.length - max}</span> : null}
    </span>
  );
}

function SharedIcon({ b }: { b: BoardRow }) {
  const shared = b.mine ? !!b.shares && (b.shares.everyone || b.shares.teams.length > 0 || b.shares.people.length > 0) : true;
  const label = !b.mine
    ? `Shared by ${b.owner?.display_name ?? "someone"}`
    : shared
      ? b.shares?.everyone
        ? "Shared with everyone"
        : "Shared with some people"
      : "Private: only you";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="text-muted-foreground" aria-label={label}>
          {shared ? <Users className="size-3.5" /> : <Lock className="size-3.5" />}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function Who({ b }: { b: BoardRow }) {
  const { data: me } = useMe();
  const user = b.mine ? (me ? { user_id: me.user.user_id, display_name: me.user.display_name, avatar_path: me.user.avatar_path } : null) : b.owner;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <UserAvatar user={user} size="xs" />
      <span className="truncate">{b.mine ? "You" : (b.owner?.display_name ?? "Someone")}</span>
    </span>
  );
}

function BoardCardTile({ b, starred, projects }: { b: BoardRow; starred: boolean; projects: ProjectLite[] }) {
  const home = projects.find((p) => p.id === b.project_id);
  const count = b.project_keys?.length ?? 0;
  return (
    <Link
      href={`/boards/${b.id}`}
      data-testid="board-row"
      className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-px hover:border-foreground/15 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-brand/10 to-transparent opacity-70 transition-opacity group-hover:opacity-100" />
      <div className="relative flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand ring-1 ring-inset ring-brand/15">
          <Columns3 className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold">{b.name}</h3>
            <SharedIcon b={b} />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{count ? `${count} project${count === 1 ? "" : "s"}` : "Custom query"}</p>
        </div>
        <StarButton kind="board" id={b.id} name={b.name} starred={starred} className="-mt-1 -mr-1" />
      </div>
      <div className="relative min-h-[2.75rem]">
        <ProjectChips b={b} projects={projects} />
      </div>
      <div className="relative flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <Who b={b} />
        {home ? (
          <span className="flex min-w-0 items-center gap-1" title={`Shown under ${home.name}`}>
            <ProjectIcon project={home} className="size-4 rounded-sm text-[8px]" />
            <span className="truncate">{home.name}</span>
          </span>
        ) : (
          <span className="shrink-0">{relativeTime(b.updated_at)}</span>
        )}
      </div>
    </Link>
  );
}

/** Boards as a list: one row each, with the details that fit the screen (fewer on phones). */
function BoardList({ rows, starred, projects }: { rows: BoardRow[]; starred: Set<string>; projects: ProjectLite[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map((b) => {
        const home = projects.find((p) => p.id === b.project_id);
        return (
          <li key={b.id} className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40">
            <Link href={`/boards/${b.id}`} data-testid="board-row" className="flex min-w-0 flex-1 items-center gap-3 focus-visible:outline-none">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand ring-1 ring-inset ring-brand/15">
                <Columns3 className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-semibold">{b.name}</span>
                  <SharedIcon b={b} />
                </div>
                <div className="mt-1">
                  <ProjectChips b={b} projects={projects} max={4} />
                </div>
              </div>
              <span className="hidden w-40 shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:flex">
                {home ? (
                  <>
                    <ProjectIcon project={home} className="size-4 rounded-sm text-[8px]" />
                    <span className="truncate">{home.name}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground/70">No home project</span>
                )}
              </span>
              <span className="hidden w-32 shrink-0 text-xs text-muted-foreground sm:flex">
                <Who b={b} />
              </span>
              <span className="hidden w-24 shrink-0 truncate text-right text-xs text-muted-foreground lg:block">{relativeTime(b.updated_at)}</span>
            </Link>
            <StarButton kind="board" id={b.id} name={b.name} starred={starred.has(b.id)} />
          </li>
        );
      })}
    </ul>
  );
}
