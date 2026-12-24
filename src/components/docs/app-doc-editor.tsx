"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { FileX, ImagePlus, Lock } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { useDoc } from "./hooks";
import { useLiveDoc, userColor, type LiveUser } from "./use-live-doc";
import { DocEditor } from "./doc-editor";
import { DocView } from "./doc-view";
import { pickDocImage } from "./doc-help";
import { Presence, SaveBadge, TitleInput, usePresence } from "./doc-page";
import { appBridge, toApp } from "./app-bridge";
import type { DocDetail } from "./types";

const ITEM_PATH = /^\/p\/([A-Za-z][A-Za-z0-9]{1,5})\/items\/(\d{1,9})\/?$/;
const DOC_PATH = /^\/docs\/[0-9a-f-]{36}\/([0-9a-f-]{36})\/?$/;

/**
 * The Docs editor alone, for the Workloop phone app's WebView: the page title
 * and the same live editor as the web, with no menus or sidebar. It tells the
 * app when it's ready, after each save, and when a ticket or page link is
 * tapped (see docs/mobile-app.md).
 */
export function AppDocEditor({ docId }: { docId: string }) {
  const search = useSearchParams();
  const { setTheme } = useTheme();
  const theme = search.get("theme");
  useEffect(() => {
    if (theme === "light" || theme === "dark") setTheme(theme);
  }, [theme, setTheme]);

  const { data, error, isPending } = useDoc(docId);
  const problem = useMemo(() => {
    if (error && !data) {
      if (error instanceof ApiClientError && error.status === 401) return { title: "Signed out", text: "Go back to the Workloop app and open the page again." };
      if (error instanceof ApiClientError && (error.status === 404 || error.status === 403)) {
        return { title: "Page not found", text: "It may have been deleted, or you don't have access to it." };
      }
      return { title: "Couldn't load this page", text: error.message };
    }
    if (data?.doc.deleted_at) return { title: "This page is in the trash", text: "Restore it in Workloop to edit it again." };
    return null;
  }, [error, data]);

  useEffect(() => {
    if (problem) toApp({ type: "error", message: `${problem.title}. ${problem.text}` });
  }, [problem]);

  if (problem) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center" role="alert">
        <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><FileX className="size-5" /></span>
        <h1 className="text-lg font-semibold">{problem.title}</h1>
        <p className="max-w-xs text-sm text-muted-foreground">{problem.text}</p>
      </div>
    );
  }
  if (isPending || !data) {
    return (
      <div className="space-y-3 px-5 pt-8">
        <Skeleton className="h-9 w-2/3" />
        {[92, 85, 70, 80].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}
      </div>
    );
  }
  return <Editing detail={data} />;
}

function Editing({ detail }: { detail: DocDetail }) {
  const { data: me } = useMe();
  const docId = detail.doc.id;
  const canEdit = detail.my_role !== "viewer" && !detail.doc.deleted_at;
  const [readOnlyNow, setReadOnlyNow] = useState(false);
  const [title, setTitleState] = useState(detail.doc.title === "Untitled" ? "" : detail.doc.title);
  const titleRef = useRef(title);
  useEffect(() => {
    titleRef.current = title;
  }, [title]);
  const editorRef = useRef<Editor | null>(null);
  const readySent = useRef(false);

  const user = useMemo<LiveUser | null>(
    () => (me ? { id: me.user.user_id, name: me.user.display_name, color: userColor(me.user.user_id), avatar_path: me.user.avatar_path } : null),
    [me],
  );

  const live = useLiveDoc({
    docId,
    serverState: detail.ydoc_state,
    canEdit: canEdit && !readOnlyNow,
    user,
    onSaved: (r) => toApp({ type: "saved", version: r.version, title: titleRef.current.trim() || "Untitled" }),
    onRemoteTitle: (t) => setTitleState(t === "Untitled" ? "" : t),
    onReadOnly: () => setReadOnlyNow(true),
  });
  const editable = canEdit && !readOnlyNow;
  const hasYjs = !!detail.ydoc_state || editable;
  const presence = usePresence(live.awareness, me?.user.user_id);

  const onEditor = useCallback((e: Editor | null) => {
    editorRef.current = e;
    if (e && !readySent.current) {
      readySent.current = true;
      toApp({ type: "ready" });
    }
  }, []);
  // A page shown without the live editor (read only, no live state) is ready at once.
  useEffect(() => {
    if (!hasYjs && !readySent.current) {
      readySent.current = true;
      toApp({ type: "ready" });
    }
  }, [hasYjs]);

  // Inside the app, ticket and page links go to the app instead of opening here.
  const onClickCapture = (e: React.MouseEvent) => {
    if (!appBridge()) return;
    const target = e.target as HTMLElement;
    const mention = target.closest(".wl-mention[data-kind=item]");
    if (mention) {
      const m = /^([A-Za-z][A-Za-z0-9]{1,5})-(\d+)$/.exec(mention.getAttribute("data-label") ?? "");
      if (m) {
        e.preventDefault();
        e.stopPropagation();
        toApp({ type: "openItem", projectKey: m[1]!.toUpperCase(), number: Number(m[2]) });
      }
      return;
    }
    const a = target.closest("a[href]");
    if (!a) return;
    let url: URL;
    try {
      url = new URL(a.getAttribute("href")!, window.location.href);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) return;
    const item = ITEM_PATH.exec(url.pathname);
    const doc = DOC_PATH.exec(url.pathname);
    if (item) {
      e.preventDefault();
      e.stopPropagation();
      toApp({ type: "openItem", projectKey: item[1]!.toUpperCase(), number: Number(item[2]) });
    } else if (doc) {
      e.preventDefault();
      e.stopPropagation();
      toApp({ type: "openDoc", id: doc[1]! });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-20 flex h-11 shrink-0 items-center gap-1 border-b bg-background/95 px-3 backdrop-blur">
        <div className="min-w-0 flex-1">
          {!editable ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" /> View only</span>
          ) : null}
        </div>
        <SaveBadge save={editable ? live.saveState : "readonly"} live={live.live} lastSavedAt={live.lastSavedAt} />
        <Presence users={presence} />
        {editable && hasYjs ? (
          <Button variant="ghost" size="icon" className="size-8" aria-label="Insert image" onClick={() => pickDocImage(docId)}>
            <ImagePlus />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" id="doc-scroll" onClickCapture={onClickCapture}>
        <article className="mx-auto w-full max-w-3xl px-5 pt-6 pb-24">
          <TitleInput
            value={title}
            disabled={!editable}
            autoFocus={false}
            onChange={(t) => {
              setTitleState(t);
              live.setTitle(t.trim() || "Untitled");
            }}
            onEnter={() => editorRef.current?.chain().focus("start").run()}
            onFocusChange={() => {}}
          />
          <div className="mt-4">
            {hasYjs ? (
              live.ready && live.ydoc && live.awareness ? (
                <DocEditor key={docId} docId={docId} ydoc={live.ydoc} awareness={live.awareness} user={user} editable={editable} onEditor={onEditor} />
              ) : (
                <div className="space-y-2.5">{[92, 85, 70].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}</div>
              )
            ) : (
              <DocView content={detail.doc.content} />
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
