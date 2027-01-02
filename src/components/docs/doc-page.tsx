"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "@/components/app/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import type { Awareness } from "y-protocols/awareness";
import { AlertCircle, Check, CloudOff, Copy, FilePlus2, FileX, History, ImagePlus, Loader2, MoreHorizontal, Radio, RotateCcw, Search, Trash2 } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DocSkeleton } from "@/components/app/skeletons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { UserAvatar } from "@/components/common/user-avatar";
import { ApiClientError } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import type { LiveStatusInfo } from "@/lib/client/live/transport";
import { docKeys, useCreateDoc, useDoc, usePatchTree, useRenameDoc, useRestoreDoc, useSpace, useTrashDoc } from "./hooks";
import { useLiveDoc, userColor, type LiveUser, type SaveState } from "./use-live-doc";
import { DocEditor } from "./doc-editor";
import { DocView } from "./doc-view";
import { DocIcon, EmojiPicker } from "./pickers";
import { HistoryPanel } from "./history-panel";
import { ShareMenu } from "./share-menu";
import { LinksPanel } from "./links-panel";
import { TreeButton } from "./space-layout";
import { DocShortcutsButton, InsertImageButton, pickDocImage } from "./doc-help";
import { FindBar, OutlineButton, ViewMenu, type ViewPrefs } from "./doc-tools";
import type { DocDetail } from "./types";
import { forgetOpenDoc, useRegisterOpenDoc } from "./open-doc-tabs";

export function DocPage({ spaceId, docId }: { spaceId: string; docId: string }) {
  const { data, error, isPending } = useDoc(docId);
  const space = useSpace(spaceId);
  const userId = useMe().data?.user.user_id;
  const unavailable = error instanceof ApiClientError && (error.status === 404 || error.status === 403);

  useEffect(() => {
    if (userId && (unavailable || data?.doc.deleted_at)) forgetOpenDoc(userId, docId);
  }, [userId, unavailable, data?.doc.deleted_at, docId]);

  useCrumbs([
    { label: "Docs", href: "/docs" },
    { label: space.data?.space.name ?? data?.space.name ?? "Space", href: `/docs/${spaceId}` },
    ...(data?.path ?? []).slice(-2).map((p) => ({ label: p.title || "Untitled", href: `/docs/${spaceId}/${p.id}` })),
    { label: data?.doc.title || "Untitled" },
  ]);

  if (error && (!data || unavailable)) {
    return (
      <Empty className="m-4 border md:m-6">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FileX /></EmptyMedia>
          <EmptyTitle>{unavailable ? "Page not found" : "Couldn't load this page"}</EmptyTitle>
          <EmptyDescription>{unavailable ? "It may have been deleted, or you don't have access to it." : error.message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline"><Link href={`/docs/${spaceId}`}>Back to the space</Link></Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (isPending || !data) return <DocSkeleton />;
  return <DocScreen key={docId} detail={data} />;
}


/** People on this page right now (from awareness), one entry per person. */
export function usePresence(awareness: Awareness | null, selfId: string | undefined) {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!awareness) return () => {};
      awareness.on("change", cb);
      return () => awareness.off("change", cb);
    },
    [awareness],
  );
  const snapshot = useRef<{ key: string; list: LiveUser[] }>({ key: "", list: [] });
  const get = useCallback(() => {
    if (!awareness) return snapshot.current.list;
    const seen = new Map<string, LiveUser>();
    awareness.getStates().forEach((s, client) => {
      const u = (s as { user?: LiveUser & { id?: string } }).user;
      if (!u || client === awareness.clientID || !u.id || u.id === selfId) return;
      if (!seen.has(u.id)) seen.set(u.id, u);
    });
    const list = [...seen.values()];
    const key = list.map((u) => `${u.id}:${u.name}`).join("|");
    if (key !== snapshot.current.key) snapshot.current = { key, list };
    return snapshot.current.list;
  }, [awareness, selfId]);
  return useSyncExternalStore(subscribe, get, () => snapshot.current.list);
}

export function SaveBadge({ save, live, lastSavedAt }: { save: SaveState; live: LiveStatusInfo; lastSavedAt: string | null }) {
  const offline = save === "offline" || live.status === "offline";
  let icon = <Check className="size-3.5" />;
  let text = "Saved";
  let tone = "text-muted-foreground";
  if (offline) {
    icon = <CloudOff className="size-3.5" />;
    text = "Offline: saved on this device";
    tone = "text-warning bg-warning/10";
  } else if (save === "saving") {
    icon = <Loader2 className="size-3.5 animate-spin" />;
    text = "Saving…";
  } else if (save === "unsaved") {
    icon = <span className="size-1.5 rounded-full bg-muted-foreground/60" />;
    text = "Editing";
  } else if (save === "error") {
    icon = <AlertCircle className="size-3.5" />;
    text = "Couldn't save, retrying";
    tone = "text-destructive";
  } else if (save === "readonly") {
    icon = null as unknown as React.JSX.Element;
    text = "Read only";
  }
  const liveTip =
    live.status === "live"
      ? live.peers
        ? `Live: ${live.peers} other ${live.peers === 1 ? "person" : "people"} here`
        : "Live: changes sync instantly"
      : live.status === "disabled"
        ? (live.reason ?? "Live sync is off; changes are saved")
        : live.status === "retrying"
          ? "Reconnecting live sync…"
          : live.status === "offline"
            ? "Offline: edits merge when you reconnect"
            : "Connecting…";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap", tone)} aria-live="polite">
          {save !== "readonly" && live.status === "live" && !offline ? <Radio className="size-3.5 text-success" aria-label="Live" /> : null}
          {icon}
          <span className={cn(offline ? "" : "max-sm:hidden")}>{text}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <div>{liveTip}</div>
        {lastSavedAt ? <div className="opacity-80">Last saved {formatDistanceToNow(new Date(lastSavedAt), { addSuffix: true })}</div> : null}
      </TooltipContent>
    </Tooltip>
  );
}

export function Presence({ users }: { users: LiveUser[] }) {
  if (!users.length) return null;
  const shown = users.slice(0, 4);
  return (
    <div className="flex items-center -space-x-1.5 pr-1">
      {shown.map((u) => (
        <Tooltip key={u.id}>
          <TooltipTrigger asChild>
            <span className="rounded-full ring-2 ring-background" style={{ boxShadow: `0 0 0 3.5px ${u.color}` }}>
              <UserAvatar user={{ user_id: u.id, display_name: u.name, avatar_path: u.avatar_path }} size="sm" />
            </span>
          </TooltipTrigger>
          <TooltipContent>{u.name} is here</TooltipContent>
        </Tooltip>
      ))}
      {users.length > shown.length ? (
        <span className="z-10 inline-flex size-6 items-center justify-center rounded-full bg-muted text-3xs font-medium ring-2 ring-background">+{users.length - shown.length}</span>
      ) : null}
    </div>
  );
}

export function TitleInput({
  value,
  onChange,
  disabled,
  autoFocus,
  onEnter,
  onFocusChange,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  autoFocus: boolean;
  onEnter: () => void;
  onFocusChange: (focused: boolean) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      maxLength={300}
      readOnly={disabled}
      placeholder="Untitled"
      aria-label="Page title"
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ""))}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter();
        }
      }}
      className="w-full resize-none overflow-hidden bg-transparent text-[2rem] leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground/40 md:text-[2.5rem]"
    />
  );
}

function DocScreen({ detail }: { detail: DocDetail }) {
  const router = useRouter();
  const search = useSearchParams();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const docId = detail.doc.id;
  const spaceId = detail.doc.space_id;
  const trashed = !!detail.doc.deleted_at;
  const canEdit = detail.my_role !== "viewer" && !trashed;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [title, setTitleState] = useState(detail.doc.title === "Untitled" ? "" : detail.doc.title);
  useRegisterOpenDoc(trashed ? undefined : me?.user.user_id, docId, spaceId, title);
  const [readOnlyNow, setReadOnlyNow] = useState(false);
  const editorRef = useRef<import("@tiptap/react").Editor | null>(null);
  /** The same editor as state, for the header tools that follow it. */
  const [editor, setEditor] = useState<import("@tiptap/react").Editor | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  // The header decides what fits by its own width, not the window's: the left menu and the page
  // tree can leave it narrow on a wide screen (WL-37). Narrow: Find and Insert image move to More.
  const [headerRef, headerWidth] = useElementWidth<HTMLDivElement>();
  const compact = headerWidth > 0 && headerWidth < 760;
  const roomy = headerWidth >= 900;
  const [view, setView] = useState<ViewPrefs>({ focus: false, hidden: false });
  const patchTree = usePatchTree();
  const rename = useRenameDoc(spaceId);
  const createDoc = useCreateDoc(spaceId);
  const trashDoc = useTrashDoc(spaceId);
  const restoreDoc = useRestoreDoc(spaceId);

  const user = useMemo<LiveUser | null>(
    () => (me ? { id: me.user.user_id, name: me.user.display_name, color: userColor(me.user.user_id), avatar_path: me.user.avatar_path } : null),
    [me],
  );

  const showTitle = (t: string) => {
    patchTree(spaceId, (docs) => docs.map((d) => (d.id === docId ? { ...d, title: t || "Untitled" } : d)));
    qc.setQueryData<DocDetail>(docKeys.doc(docId), (d) => (d ? { ...d, doc: { ...d.doc, title: t || "Untitled" } } : d));
  };

  const live = useLiveDoc({
    docId,
    serverState: detail.ydoc_state,
    canEdit: canEdit && !readOnlyNow,
    user,
    onRemoteTitle: (t) => {
      setTitleState(t === "Untitled" ? "" : t);
      showTitle(t);
    },
    onReadOnly: () => {
      setReadOnlyNow(true);
      toast.error("You can only read this page now", { description: "Your edit access changed. Reload to see the latest version." });
    },
  });

  // Renamed elsewhere (page tree, another tab): follow it unless the title is being typed here.
  const titleFocused = useRef(false);
  const serverTitle = detail.doc.title;
  useEffect(() => {
    if (titleFocused.current) return;
    setTitleState((cur) => ((cur || "Untitled") === serverTitle ? cur : serverTitle === "Untitled" ? "" : serverTitle));
  }, [serverTitle]);

  const presence = usePresence(live.awareness, me?.user.user_id);
  const editable = canEdit && !readOnlyNow;
  const onEditor = useCallback((e: import("@tiptap/react").Editor | null) => {
    editorRef.current = e;
    setEditor(e);
  }, []);

  // Ctrl/⌘ F finds in the page (not the whole browser window) once the editor is there.
  useEffect(() => {
    if (!editor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor]);

  const updatedBy = detail.updated_by_user;
  const hasYjs = !!detail.ydoc_state || editable;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={headerRef} className="sticky top-0 z-20 flex h-12 min-w-0 shrink-0 items-center gap-1 overflow-x-auto border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-background/95 px-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:px-4">
        <TreeButton />
        {editor && findOpen ? (
          // Find sits in the header row, on the left, while it's open.
          <div className="flex min-w-0 flex-1 items-center pr-1">
            <FindBar editor={editor} editable={editable} onClose={() => setFindOpen(false)} />
          </div>
        ) : (
          <>
            <div className="min-w-0 flex-1 truncate text-sm text-muted-foreground md:hidden">{title || "Untitled"}</div>
            <div className="hidden flex-1 md:block" />
          </>
        )}
        <SaveBadge save={trashed ? "readonly" : live.saveState} live={live.live} lastSavedAt={live.lastSavedAt} />
        <Presence users={presence} />
        <LinksPanel detail={detail} canEdit={canEdit} />
        {editable && hasYjs && !compact ? <InsertImageButton docId={docId} /> : null}
        {editable && hasYjs && !compact ? <DocShortcutsButton /> : null}
        {editor ? <OutlineButton editor={editor} /> : null}
        {editor && !findOpen && !compact ? (
          <Button variant="ghost" size="icon" className="size-8 max-md:hidden" aria-label="Find in page" title="Find in page (Ctrl/⌘ F)" onClick={() => setFindOpen(true)}>
            <Search />
          </Button>
        ) : null}
        {editor ? <ViewMenu editor={editor} prefs={view} onChange={setView} /> : null}
        <Button variant="ghost" size="sm" className="h-8 gap-1.5" onClick={() => setHistoryOpen(true)} aria-label="Version history">
          <History className="size-4" /> {roomy ? <span>History</span> : null}
        </Button>
        <ShareMenu detail={detail} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="More actions"><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem
              onSelect={() => {
                void navigator.clipboard.writeText(`${siteOrigin()}/docs/${spaceId}/${docId}`);
                toast.success("Link copied");
              }}
            >
              <Copy /> Copy link
            </DropdownMenuItem>
            {editor && compact ? (
              <DropdownMenuItem onSelect={() => setFindOpen(true)}>
                <Search /> Find in page
              </DropdownMenuItem>
            ) : null}
            {editable && hasYjs && compact ? (
              <DropdownMenuItem onSelect={() => pickDocImage(docId)}>
                <ImagePlus /> Insert image
              </DropdownMenuItem>
            ) : null}
            {canEdit ? (
              <DropdownMenuItem
                onSelect={() =>
                  {
                    const t = startActionToast("Creating a sub-page…");
                    createDoc.mutate({ parent_id: docId }, { onSettled: () => t.dismiss(), onSuccess: ({ doc }) => router.push(`/docs/${spaceId}/${doc.id}?new=1`) });
                  }
                }
              >
                <FilePlus2 /> Add sub-page
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => setHistoryOpen(true)}><History /> Version history</DropdownMenuItem>
            {canEdit ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    const t = startActionToast("Moving to the trash…");
                    trashDoc.mutate(docId, {
                      onSuccess: ({ trashed: n }) => {
                        if (me) forgetOpenDoc(me.user.user_id, docId);
                        t.success(n > 1 ? `Moved ${n} pages to the trash` : "Moved to the trash");
                        router.push(`/docs/${spaceId}`);
                      },
                      onError: () => t.dismiss(),
                    });
                  }}
                >
                  <Trash2 /> Move to trash
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {trashed ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-destructive/10 px-4 py-2 text-sm text-destructive md:px-6">
          <Trash2 className="size-4" />
          <span className="flex-1">This page is in the trash.</span>
          {detail.my_role !== "viewer" ? (
            <PendingButton size="sm" variant="outline" className="h-7" onClick={() => restoreDoc.mutate(docId)} pending={restoreDoc.isPending}>
              <RotateCcw /> Restore
            </PendingButton>
          ) : null}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto" id="doc-scroll">
        <article className="mx-auto w-full max-w-3xl px-5 pt-10 pb-24 md:px-12 md:pt-16">
          <div className="group/head mb-2">
            {detail.doc.icon ? (
              <EmojiPicker
                value={detail.doc.icon}
                disabled={!editable}
                onChange={(icon) => rename.mutate({ id: docId, icon })}
                trigger={
                  <button
                    type="button"
                    {...pendingProps(rename.isPending && rename.variables?.icon !== undefined)}
                    className={cn("mb-3 rounded-lg p-1 text-5xl leading-none transition-colors hover:bg-accent disabled:hover:bg-transparent", pendingClass(rename.isPending && rename.variables?.icon !== undefined))}
                    disabled={!editable}
                    aria-label="Change icon"
                  >
                    <DocIcon icon={detail.doc.icon} />
                  </button>
                }
              />
            ) : editable ? (
              <div className="mb-1 h-8 opacity-0 transition-opacity group-hover/head:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                <EmojiPicker value={null} onChange={(icon) => rename.mutate({ id: docId, icon })} />
              </div>
            ) : null}
            <TitleInput
              value={title}
              disabled={!editable}
              autoFocus={search.get("new") === "1" && editable}
              onChange={(t) => {
                setTitleState(t);
                showTitle(t);
                live.setTitle(t.trim() || "Untitled");
              }}
              onEnter={() => editorRef.current?.chain().focus("start").run()}
              onFocusChange={(f) => {
                titleFocused.current = f;
              }}
            />
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {updatedBy ? (
                <span className="inline-flex items-center gap-1.5">
                  <UserAvatar user={updatedBy} size="xs" />
                  Edited by {updatedBy.display_name} {formatDistanceToNow(new Date(live.lastSavedAt ?? detail.doc.updated_at), { addSuffix: true })}
                </span>
              ) : (
                <span>Created {formatDistanceToNow(new Date(detail.doc.created_at), { addSuffix: true })}</span>
              )}
              {detail.my_role === "viewer" ? <span className="rounded bg-muted px-1.5 py-0.5">View only</span> : null}
            </div>
          </div>

          <div className="mt-6">
            {hasYjs ? (
              live.ready && live.ydoc && live.awareness ? (
                <DocEditor key={docId} docId={docId} ydoc={live.ydoc} awareness={live.awareness} user={user} editable={editable} onEditor={onEditor} focusMode={view.focus} showHidden={view.hidden} />
              ) : (
                <div className="space-y-2.5">{[92, 85, 70].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}</div>
              )
            ) : (
              <DocView content={detail.doc.content} />
            )}
          </div>
        </article>
      </div>

      <HistoryPanel
        docId={docId}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        canEdit={editable}
        onRestored={(r) => {
          live.applyServerUpdate(r.update);
          setTitleState(r.title === "Untitled" ? "" : r.title);
          showTitle(r.title);
          void qc.invalidateQueries({ queryKey: docKeys.doc(docId) });
        }}
      />
    </div>
  );
}

/** An element's width, kept current with a ResizeObserver (0 until measured). */
function useElementWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.current.observe(el);
  }, []);
  return [ref, width];
}
