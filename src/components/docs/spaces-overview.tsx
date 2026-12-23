"use client";

import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Archive, BookOpen, FileText, Lock, Plus, RotateCcw, Trash2, Users } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { post } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { useInvalidateDocs, useRecentDocs, useSpacesOverview } from "./hooks";
import { DocIcon, SpaceIcon } from "./pickers";
import type { SpaceOverviewRow } from "./types";

function SpaceCard({ s }: { s: SpaceOverviewRow }) {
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
      <div className="flex items-start justify-between gap-2">
        <SpaceIcon id={s.id} icon={s.icon} size="lg" />
        <div className="flex items-center gap-1.5">
          {s.visibility === "private" ? <Lock className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
          {s.archived_at ? <Badge variant="secondary" className="gap-1"><Archive className="size-3" /> Archived</Badge> : null}
          {s.deleted_at ? <Badge variant="destructive" className="gap-1"><Trash2 className="size-3" /> Trash</Badge> : null}
        </div>
      </div>
      <div className="mt-3 mb-3 min-w-0">
        <div className="truncate font-medium">{s.name}</div>
        <p className="mt-0.5 line-clamp-2 min-h-10 text-sm text-muted-foreground">{s.description || "No description"}</p>
      </div>
      <div className="mt-auto flex items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><FileText className="size-3.5" /> {s.doc_count}</span>
        <span className="inline-flex items-center gap-1"><Users className="size-3.5" /> {s.member_count}</span>
        <span className="ml-auto truncate">{s.last_edited_at ? `Edited ${formatDistanceToNow(new Date(s.last_edited_at), { addSuffix: true })}` : "No pages yet"}</span>
      </div>
    </>
  );
  const cls = cn("group flex flex-col rounded-xl border bg-card p-4 transition-all", s.deleted_at ? "opacity-70" : "hover:-translate-y-px hover:border-foreground/20 hover:shadow-sm");
  if (s.deleted_at) {
    return (
      <div className={cls}>
        {body}
        <PendingButton variant="outline" size="sm" className="mt-3" onClick={() => restore.mutate()} pending={restore.isPending}><RotateCcw /> Restore space</PendingButton>
      </div>
    );
  }
  return <Link href={`/docs/${s.id}`} className={cls}>{body}</Link>;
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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Docs"
        description="Specs, notes and handbooks, edited together live."
        icon={<PageIcon icon={BookOpen} />}
        actions={canCreate ? <Button size="sm" onClick={() => create.open("space")}><Plus /> New space</Button> : null}
      />
      <PageBody className="space-y-10">
        {recent && recent.length ? (
          <section>
            <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Recently edited</h2>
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

        <section>
          <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Spaces</h2>
          {isPending ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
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
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {active.map((s) => <SpaceCard key={s.id} s={s} />)}
              {canCreate ? (
                <button
                  type="button"
                  onClick={() => create.open("space")}
                  className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent/40 hover:text-foreground"
                >
                  <Plus className="size-5" /> New space
                </button>
              ) : null}
            </div>
          )}
        </section>

        {other.length ? (
          <section>
            <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Archived and trash</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{other.map((s) => <SpaceCard key={s.id} s={s} />)}</div>
          </section>
        ) : null}
      </PageBody>
    </div>
  );
}
