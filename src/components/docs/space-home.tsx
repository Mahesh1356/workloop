"use client";

import { useMemo } from "react";
import Link from "@/components/app/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { FilePlus2, FileText, Globe, Lock, Settings2, Users } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { UserAvatar } from "@/components/common/user-avatar";
import { useCreateDoc, useSpace } from "./hooks";
import { DocIcon, SpaceIcon } from "./pickers";
import { TreeButton, useSpaceShell } from "./space-layout";
import { buildTree } from "./tree-utils";

/** Space landing page: about the space, top-level pages and recently edited pages. */
export function SpaceHome({ spaceId }: { spaceId: string }) {
  const router = useRouter();
  const { data, isPending } = useSpace(spaceId);
  const { openSettings } = useSpaceShell();
  const create = useCreateDoc(spaceId);
  useCrumbs([{ label: "Docs", href: "/docs" }, { label: data?.space.name ?? "Space" }]);

  const tree = useMemo(() => buildTree(data?.docs ?? []), [data?.docs]);
  const recent = useMemo(() => [...(data?.docs ?? [])].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 6), [data?.docs]);
  const canEdit = !!data && data.my_role !== "viewer" && !data.space.deleted_at;
  const newPage = () => create.mutate({}, { onSuccess: ({ doc }) => router.push(`/docs/${spaceId}/${doc.id}?new=1`) });

  if (isPending || !data) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 px-5 py-10 md:px-10">
        <Skeleton className="size-12 rounded-xl" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-3 pt-6 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      </div>
    );
  }
  const s = data.space;
  const admins = data.members.filter((m) => m.user && m.role === "admin").slice(0, 5);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex h-12 items-center gap-1 border-b px-2 md:hidden">
        <TreeButton />
        <span className="truncate text-sm font-medium">{s.name}</span>
      </div>
      <div className="mx-auto w-full max-w-4xl px-5 py-8 md:px-10 md:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <SpaceIcon id={s.id} icon={s.icon} size="lg" className="mb-4 size-12 rounded-xl [&_svg]:size-6" />
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{s.name}</h1>
            {s.description ? <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{s.description}</p> : null}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                {s.visibility === "private" ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}
                {s.visibility === "private" ? "Private space" : "Visible to the workspace"}
              </span>
              <span className="inline-flex items-center gap-1.5"><FileText className="size-3.5" /> {data.docs.length} {data.docs.length === 1 ? "page" : "pages"}</span>
              {admins.length ? (
                <button type="button" onClick={() => openSettings("members")} className="inline-flex items-center gap-1.5 hover:text-foreground">
                  <span className="flex -space-x-1">{admins.map((m) => <UserAvatar key={m.id} user={m.user} size="xs" className="ring-2 ring-background" />)}</span>
                  {data.members.length} {data.members.length === 1 ? "member" : "members"}
                </button>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" onClick={() => openSettings("members")}><Users /> Members</Button>
            <Button variant="outline" size="sm" onClick={() => openSettings("general")} aria-label="Space settings"><Settings2 /></Button>
            {canEdit ? <PendingButton size="sm" onClick={newPage} pending={create.isPending}><FilePlus2 /> New page</PendingButton> : null}
          </div>
        </div>

        {data.docs.length === 0 ? (
          <Empty className="mt-10 border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><FileText /></EmptyMedia>
              <EmptyTitle>No pages yet</EmptyTitle>
              <EmptyDescription>
                {canEdit ? "Start with a spec, meeting notes or a handbook page. Pages can be nested and edited together live." : "Nobody has written anything here yet."}
              </EmptyDescription>
            </EmptyHeader>
            {canEdit ? (
              <EmptyContent>
                <PendingButton onClick={newPage} pending={create.isPending}><FilePlus2 /> Create the first page</PendingButton>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <>
            <section className="mt-10">
              <h2 className="mb-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Pages</h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {tree.map((n) => (
                  <Link key={n.id} href={`/docs/${spaceId}/${n.id}`} className="group flex items-start gap-3 rounded-lg border bg-card p-3 transition-colors hover:border-foreground/20 hover:bg-accent/40">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-lg"><DocIcon icon={n.icon} className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{n.title || "Untitled"}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {n.children.length ? `${n.children.length} sub-page${n.children.length === 1 ? "" : "s"} · ` : ""}
                        Edited {formatDistanceToNow(new Date(n.updated_at), { addSuffix: true })}
                      </span>
                    </span>
                    {n.is_public ? <Globe className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-label="Public" /> : null}
                  </Link>
                ))}
              </div>
            </section>
            <section className="mt-10">
              <h2 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Recently edited</h2>
              <ul className="divide-y rounded-lg border">
                {recent.map((d) => (
                  <li key={d.id}>
                    <Link href={`/docs/${spaceId}/${d.id}`} className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-accent/40">
                      <DocIcon icon={d.icon} className="size-4" />
                      <span className="min-w-0 flex-1 truncate">{d.title || "Untitled"}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
