"use client";

import Link from "@/components/app/link";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Archive, BookOpen, FileText, Lock, Plus, RotateCcw, Trash2, Users } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { groupByShortcuts, hueColor, useShortcuts } from "@/components/app/shell/shortcuts";
import { StarButton } from "@/components/common/star-button";
import { ViewToggle, useViewPref } from "@/components/common/view-toggle";
import { ListGroup, RecentIcon, StarredIcon } from "@/components/common/list-group";
import { DynamicIcon } from "@/components/common/item-meta";
import type { CSSProperties } from "react";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { CardGridSkeleton } from "@/components/app/skeletons";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { post } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { useInvalidateDocs, useRecentDocs, useSpacesOverview } from "./hooks";
import { DocIcon } from "./pickers";
import type { SpaceOverviewRow } from "./types";

function SpaceCard({ s, starred }: { s: SpaceOverviewRow; starred: boolean }) {
  const invalidate = useInvalidateDocs();
  const restore = useMutation({
    mutationFn: () => post(`/spaces/${s.id}/restore`),
    onSuccess: () => {
      invalidate(s.id);
      toast.success(`${s.name} restored`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't restore the space")),
  });
  const hue = hueColor(s.id);
  const edited = s.last_edited_at ? formatDistanceToNow(new Date(s.last_edited_at), { addSuffix: true }) : "No pages yet";
  // A space is a pile of pages: a faint second sheet peeks out under the card.
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="tint flex size-10 items-center justify-center rounded-lg border [&_svg]:size-5" style={{ "--tint": hue } as CSSProperties} aria-hidden>
          <DynamicIcon name={s.icon || "book-open"} />
        </span>
        <div className="flex items-center gap-1">
          {s.archived_at ? <Badge variant="secondary" className="gap-1"><Archive className="size-3" /> Archived</Badge> : null}
          {s.deleted_at ? <Badge variant="destructive" className="gap-1"><Trash2 className="size-3" /> Trash</Badge> : null}
          {!s.deleted_at && !s.archived_at ? <StarButton kind="space" id={s.id} name={s.name} starred={starred} className="-mt-1 -mr-1" /> : null}
        </div>
      </div>
      <div className="min-w-0">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{s.name}</span>
          {s.visibility === "private" ? <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Private" /> : null}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-10 text-ui leading-5 text-muted-foreground">{s.description || "No description"}</p>
      </div>
      <dl className="mt-auto grid grid-cols-3 divide-x border-t pt-3 text-xs">
        <div className="pr-2">
          <dt className="text-2xs text-muted-foreground">Pages</dt>
          <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold tabular-nums"><FileText className="size-3.5" style={{ color: hue }} aria-hidden /> {s.doc_count}</dd>
        </div>
        <div className="px-3">
          <dt className="text-2xs text-muted-foreground">Members</dt>
          <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold tabular-nums"><Users className="size-3.5 text-muted-foreground" aria-hidden /> {s.member_count}</dd>
        </div>
        <div className="min-w-0 pl-3">
          <dt className="text-2xs text-muted-foreground">Edited</dt>
          <dd className="mt-0.5 truncate font-medium" title={edited}>{edited.replace(/^about /, "")}</dd>
        </div>
      </dl>
    </>
  );
  const cls = cn(
    "group relative flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
    "isolate after:absolute after:inset-x-3 after:-bottom-[6px] after:-z-10 after:h-[6px] after:rounded-b-lg after:border after:border-t-0 after:border-border after:bg-muted",
    s.deleted_at ? "opacity-70" : "hover:-translate-y-px hover:border-foreground/15 hover:shadow-md",
  );
  if (s.deleted_at) {
    return (
      <div className={cls}>
        {body}
        <div className="px-4 pb-4"><PendingButton variant="outline" size="sm" className="w-full" onClick={() => restore.mutate()} pending={restore.isPending}><RotateCcw /> Restore space</PendingButton></div>
      </div>
    );
  }
  return <Link href={`/docs/${s.id}`} className={cls}>{body}</Link>;
}

/** One space as a row in the list view: icon, name, description, pages, members and when it was edited. */
function SpaceRow({ s, starred }: { s: SpaceOverviewRow; starred: boolean }) {
  const invalidate = useInvalidateDocs();
  const restore = useMutation({
    mutationFn: () => post(`/spaces/${s.id}/restore`),
    onSuccess: () => {
      invalidate(s.id);
      toast.success(`${s.name} restored`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't restore the space")),
  });
  const body = (
    <>
      <span className="tint flex size-9 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4.5" style={{ "--tint": hueColor(s.id) } as CSSProperties} aria-hidden>
        <DynamicIcon name={s.icon || "book-open"} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{s.name}</span>
          {s.visibility === "private" ? <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Private" /> : null}
          {s.archived_at ? <Badge variant="secondary" className="gap-1"><Archive className="size-3" /> Archived</Badge> : null}
          {s.deleted_at ? <Badge variant="destructive" className="gap-1"><Trash2 className="size-3" /> Trash</Badge> : null}
        </div>
        <p className="truncate text-xs text-muted-foreground">{s.description || "No description"}</p>
      </div>
      <span className="hidden w-20 shrink-0 text-right text-ui tabular-nums sm:block">{s.doc_count} <span className="text-xs text-muted-foreground">{s.doc_count === 1 ? "page" : "pages"}</span></span>
      <span className="hidden w-14 shrink-0 items-center justify-end gap-1 text-xs text-muted-foreground md:flex" title="Members"><Users className="size-3.5" /> {s.member_count}</span>
      <span className="hidden w-32 shrink-0 truncate text-right text-xs text-muted-foreground lg:block">
        {s.last_edited_at ? `Edited ${formatDistanceToNow(new Date(s.last_edited_at), { addSuffix: true })}` : "No pages yet"}
      </span>
      <span className="flex w-8 shrink-0 justify-end">
        {!s.deleted_at && !s.archived_at ? <StarButton kind="space" id={s.id} name={s.name} starred={starred} /> : null}
      </span>
    </>
  );
  const cls = "group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none";
  if (s.deleted_at) {
    return (
      <li className={cn(cls, "opacity-70")}>
        {body}
        <PendingButton variant="outline" size="sm" onClick={() => restore.mutate()} pending={restore.isPending}><RotateCcw /> Restore</PendingButton>
      </li>
    );
  }
  return <li><Link href={`/docs/${s.id}`} className={cls}>{body}</Link></li>;
}

/** /docs: all spaces as cards, recently edited pages, create a space. */
export function SpacesOverview() {
  useCrumbs([{ label: "Docs" }]);
  const { data: me } = useMe();
  const create = useCreateDialogs();
  const { data: spaces, isPending } = useSpacesOverview();
  const { data: recent } = useRecentDocs();
  const canCreate = me && me.user.workspace_role !== "guest";
  const active = (spaces ?? []).filter((s) => !s.deleted_at && !s.archived_at);
  const other = (spaces ?? []).filter((s) => s.deleted_at || s.archived_at);
  const { data: shortcuts } = useShortcuts();
  const g = groupByShortcuts(active, "space", (s) => s.id, shortcuts, 3);
  const [view, setView] = useViewPref("docs");
  const grid = (list: SpaceOverviewRow[], withNew = false) => view === "list" ? (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {list.map((s) => <SpaceRow key={s.id} s={s} starred={g.isStarred(s.id)} />)}
    </ul>
  ) : (
    <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {list.map((s) => <SpaceCard key={s.id} s={s} starred={g.isStarred(s.id)} />)}
      {withNew && canCreate ? (
        <button
          type="button"
          onClick={() => create.open("space")}
          className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent/40 hover:text-foreground"
        >
          <Plus className="size-5" /> New space
        </button>
      ) : null}
    </div>
  );
  const grouped = g.starred.length > 0 || g.recent.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Docs"
        description="Specs, notes and handbooks, edited together live."
        icon={<PageIcon icon={BookOpen} />}
        actions={
          <>
            <ViewToggle value={view} onChange={setView} />
            {canCreate ? <Button size="sm" onClick={() => create.open("space")}><Plus /> New space</Button> : null}
          </>
        }
      />
      <PageBody className="space-y-8">
        {recent && recent.length ? (
          <section>
            <h2 className="mb-3 flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"><FileText className="size-3.5" /> Recently edited pages</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {recent.map((d, i) => (
                <Link
                  key={d.id}
                  href={`/docs/${d.space_id}/${d.id}`}
                  className={cn(
                    "flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-2.5 transition-colors hover:border-foreground/20 hover:bg-accent/40",
                    i >= 4 && "hidden lg:flex",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-base"><DocIcon icon={d.icon} className="size-4" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{d.title || "Untitled"}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {d.space.name} · {formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {isPending ? (
          <CardGridSkeleton count={3} />
        ) : active.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><BookOpen /></EmptyMedia>
              <EmptyTitle>No spaces yet</EmptyTitle>
              <EmptyDescription>
                {canCreate ? "A space holds a tree of pages for one team or topic, like an engineering handbook or product specs." : "You haven't been added to any docs space yet."}
              </EmptyDescription>
            </EmptyHeader>
            {canCreate ? (
              <EmptyContent>
                <Button onClick={() => create.open("space")}><Plus /> Create a space</Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : grouped ? (
          <>
            {g.starred.length ? <ListGroup title="Starred" count={g.starred.length} icon={<StarredIcon />}>{grid(g.starred)}</ListGroup> : null}
            {g.recent.length ? <ListGroup title="Recently opened" icon={<RecentIcon />}>{grid(g.recent)}</ListGroup> : null}
            {!g.rest.length && view === "list" ? null : <ListGroup title="All other spaces" count={g.rest.length}>{grid(g.rest, true)}</ListGroup>}
          </>
        ) : (
          <ListGroup title="Spaces" count={active.length} icon={<BookOpen />}>{grid(active, true)}</ListGroup>
        )}

        {other.length ? (
          <section>
            <h2 className="mb-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Archived and trash</h2>
            {grid(other)}
          </section>
        ) : null}
      </PageBody>
    </div>
  );
}
