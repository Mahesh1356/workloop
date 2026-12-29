"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Link from "@/components/app/link";
import { useParams } from "next/navigation";
import { Archive, FolderX, Lock, PanelLeft, Settings2, Trash2, Users } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { TreeSkeleton } from "@/components/app/skeletons";
import { NavOutlet, usePendingPath } from "@/components/app/shell/nav-pending";
import { routeFrame } from "@/components/app/skeletons";
import { useMe } from "@/lib/client/hooks";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ApiClientError, post } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { useInvalidateDocs, useSpace } from "./hooks";
import { PageTree } from "./page-tree";
import { SpaceIcon } from "./pickers";
import { SpaceSettingsDialog } from "./space-settings-dialog";
import type { SpaceDetail } from "./types";
import { OpenDocTabs } from "./open-doc-tabs";

type ShellCtx = { openTree: () => void; openSettings: (tab?: "general" | "members") => void };
const SpaceShellContext = createContext<ShellCtx>({ openTree: () => {}, openSettings: () => {} });
export const useSpaceShell = () => useContext(SpaceShellContext);

/** Mobile-only button that opens the page tree in a sheet. */
export function TreeButton() {
  const { openTree } = useSpaceShell();
  return (
    <Button variant="ghost" size="icon" className="size-8 lg:hidden" onClick={openTree} aria-label="Show pages">
      <PanelLeft />
    </Button>
  );
}

function SpaceHeader({ detail, onSettings, inSheet }: { detail: SpaceDetail; onSettings: (tab?: "general" | "members") => void; inSheet?: boolean }) {
  const s = detail.space;
  return (
    <div className={cn("flex items-center gap-2 px-2 pt-3 pb-2", inSheet && "pr-11")}>
      <Link href={`/docs/${s.id}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 hover:bg-accent/60">
        <SpaceIcon id={s.id} icon={s.icon} size="md" />
        <span className="min-w-0">
          <span className="flex items-center gap-1 truncate text-sm font-semibold">
            <span className="truncate">{s.name}</span>
            {s.visibility === "private" ? <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Private" /> : null}
          </span>
          <span className="block truncate text-2xs text-muted-foreground">
            {detail.docs.length} {detail.docs.length === 1 ? "page" : "pages"} · {detail.my_role === "viewer" ? "Read only" : detail.my_role === "admin" ? "Admin" : "Editor"}
          </span>
        </span>
      </Link>
      <Button variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" onClick={() => onSettings("members")} aria-label="Members" title="Members">
        <Users className="size-4" />
      </Button>
      <Button variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" onClick={() => onSettings("general")} aria-label="Space settings" title="Space settings">
        <Settings2 className="size-4" />
      </Button>
    </div>
  );
}

/** Docs space frame: page tree on the left (a sheet on phones), the page or space home on the right. */
export function SpaceLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ spaceId: string; docId?: string }>();
  const spaceId = params.spaceId;
  const { data, error, isPending } = useSpace(spaceId);
  const userId = useMe().data?.user.user_id;
  const pendingPath = usePendingPath();
  const pending = pendingPath ? routeFrame(pendingPath) : null;
  const opening = pending?.kind === "space" ? pending : null;
  const currentDoc = data?.docs.find((doc) => doc.id === params.docId);
  const openingDoc = opening?.spaceId === spaceId ? data?.docs.find((doc) => doc.id === opening.docId) : undefined;
  const tab = opening?.docId
    ? { id: opening.docId, spaceId: opening.spaceId, title: openingDoc?.title || "Opening document…" }
    : currentDoc && { id: currentDoc.id, spaceId, title: currentDoc.title || "Untitled" };
  const [treeOpen, setTreeOpen] = useState(false);
  const [settings, setSettings] = useState<{ open: boolean; tab: "general" | "members" }>({ open: false, tab: "general" });
  const invalidate = useInvalidateDocs();
  const restoreSpace = useMutation({
    mutationFn: () => post(`/spaces/${spaceId}/restore`),
    onSuccess: () => {
      invalidate(spaceId);
      toast.success("Space restored");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't restore the space")),
  });
  const unarchive = useMutation({
    mutationFn: () => post(`/spaces/${spaceId}/archive`, { archived: false }),
    onSuccess: () => {
      invalidate(spaceId);
      toast.success("Space is back in the sidebar");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't unarchive the space")),
  });

  if (error && !data) {
    const nf = error instanceof ApiClientError && (error.status === 404 || error.status === 403);
    return (
      <Empty className="m-4 border md:m-6">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FolderX /></EmptyMedia>
          <EmptyTitle>{nf ? "Space not found" : "Couldn't load this space"}</EmptyTitle>
          <EmptyDescription>{nf ? "It doesn't exist, or you don't have access to it." : error.message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline"><Link href="/docs">All spaces</Link></Button>
        </EmptyContent>
      </Empty>
    );
  }

  const canEdit = !!data && data.my_role !== "viewer" && !data.space.deleted_at;
  const tree = (inSheet: boolean) => data ? (
    <>
      <SpaceHeader detail={data} inSheet={inSheet} onSettings={(tab = "general") => setSettings({ open: true, tab })} />
      <div className="px-1 pb-6">
        <PageTree spaceId={spaceId} docs={data.docs} trash={data.trash} activeId={opening?.spaceId === spaceId ? opening.docId : params.docId} canEdit={canEdit} onNavigate={() => setTreeOpen(false)} />
      </div>
    </>
  ) : (
    <TreeSkeleton />
  );

  return (
    <SpaceShellContext.Provider value={{ openTree: () => setTreeOpen(true), openSettings: (tab = "general") => setSettings({ open: true, tab }) }}>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r bg-muted/50 lg:flex xl:w-72" aria-label="Pages in this space">
          {isPending && !data ? <TreeSkeleton /> : tree(false)}
        </aside>
        <Sheet open={treeOpen} onOpenChange={setTreeOpen}>
          <SheetContent side="left" className="w-[86vw] max-w-80 gap-0 overflow-y-auto p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Pages</SheetTitle>
            </SheetHeader>
            {tree(true)}
          </SheetContent>
        </Sheet>
        <div className="flex min-w-0 flex-1 flex-col">
          {data?.space.deleted_at || data?.space.archived_at ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-warning/10 px-4 py-2 text-sm text-warning md:px-6">
              {data.space.deleted_at ? <Trash2 className="size-4" /> : <Archive className="size-4" />}
              <span className="flex-1">
                {data.space.deleted_at ? "This space is in the trash. Restore it to edit its pages again." : "This space is archived and hidden from the sidebar."}
              </span>
              {data.my_role === "admin" ? (
                data.space.deleted_at ? (
                  <PendingButton size="sm" variant="outline" className="h-7" onClick={() => restoreSpace.mutate()} pending={restoreSpace.isPending}>Restore space</PendingButton>
                ) : (
                  <PendingButton size="sm" variant="outline" className="h-7" onClick={() => unarchive.mutate()} pending={unarchive.isPending}>Unarchive</PendingButton>
                )
              ) : null}
            </div>
          ) : null}
          {userId ? <OpenDocTabs userId={userId} docId={params.docId} pendingDoc={tab} /> : null}
          <NavOutlet scope="space">{children}</NavOutlet>
        </div>
      </div>
      {data && settings.open ? (
        <SpaceSettingsDialog detail={data} open initialTab={settings.tab} onOpenChange={(v) => setSettings((s) => ({ ...s, open: v }))} />
      ) : null}
    </SpaceShellContext.Provider>
  );
}
