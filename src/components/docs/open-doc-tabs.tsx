"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FileText, X } from "lucide-react";
import Link from "@/components/app/link";
import { useStartNavigation } from "@/components/app/shell/nav-pending";
import { useActiveTabInView } from "@/lib/client/use-active-tab-in-view";
import { cn } from "@/lib/utils";

type OpenDoc = { id: string; spaceId: string; title: string };
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const changeEvent = "workloop:open-docs";
const fallback = new Map<string, string>();
const emptySnapshot = () => "[]";
const storageKey = (userId: string) => `workloop:open-docs:${userId}`;
const href = (doc: OpenDoc) => `/docs/${doc.spaceId}/${doc.id}`;

function snapshot(userId: string) {
  try {
    return fallback.get(userId) ?? sessionStorage.getItem(storageKey(userId)) ?? "[]";
  } catch {
    return fallback.get(userId) ?? "[]";
  }
}

function readTabs(raw: string): OpenDoc[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const docs = value.filter((item): item is OpenDoc =>
      !!item && typeof item.id === "string" && uuid.test(item.id)
      && typeof item.spaceId === "string" && uuid.test(item.spaceId) && typeof item.title === "string");
    return [...new Map(docs.map((doc) => [doc.id, doc])).values()];
  } catch {
    return [];
  }
}

function writeTabs(userId: string, docs: OpenDoc[]) {
  const raw = JSON.stringify(docs);
  if (raw === snapshot(userId)) return;
  try {
    sessionStorage.setItem(storageKey(userId), raw);
    fallback.delete(userId);
  } catch {
    fallback.set(userId, raw);
  }
  window.dispatchEvent(new Event(changeEvent));
}

function withActive(docs: OpenDoc[], active: OpenDoc) {
  return docs.some((doc) => doc.id === active.id)
    ? docs.map((doc) => doc.id === active.id ? active : doc)
    : [...docs, active];
}

function subscribe(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  return () => window.removeEventListener(changeEvent, onChange);
}

export function forgetOpenDoc(userId: string, id: string) {
  writeTabs(userId, readTabs(snapshot(userId)).filter((doc) => doc.id !== id));
}

export function useRegisterOpenDoc(userId: string | undefined, docId: string, spaceId: string, title: string) {
  useEffect(() => {
    if (!userId) return;
    writeTabs(userId, withActive(readTabs(snapshot(userId)), { id: docId, spaceId, title: title || "Untitled" }));
  }, [userId, docId, spaceId, title]);
}

export function OpenDocTabs({ userId, docId, pendingDoc }: { userId: string; docId?: string; pendingDoc?: OpenDoc }) {
  const router = useRouter();
  const startNavigation = useStartNavigation();
  const getSnapshot = useCallback(() => snapshot(userId), [userId]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, emptySnapshot);
  const docs = useMemo(() => readTabs(raw), [raw]);
  const visible = pendingDoc && !docs.some((doc) => doc.id === pendingDoc.id) ? [...docs, pendingDoc] : docs;
  const activeId = pendingDoc?.id ?? docId;
  const row = useActiveTabInView<HTMLDivElement>(`${activeId}:${visible.length}`);

  const close = (id: string) => {
    const open = readTabs(snapshot(userId));
    const index = open.findIndex((doc) => doc.id === id);
    const remaining = open.filter((doc) => doc.id !== id);
    writeTabs(userId, remaining);
    if (id !== docId) return;
    const next = remaining[index] ?? remaining[index - 1];
    const target = next ? href(next) : "/docs";
    startNavigation(target);
    router.replace(target);
  };

  if (!visible.length) return null;

  return (
    <nav aria-label="Open documents" className="min-w-0 shrink-0 border-b bg-muted/40">
      <div ref={row} className="flex min-w-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visible.map((doc) => {
          const current = doc.id === activeId;
          return (
            <div key={doc.id} className={cn(
              "flex h-9 max-w-56 min-w-28 shrink-0 items-center border-t-2 border-r border-t-transparent pr-1 text-muted-foreground hover:bg-accent/50",
              current && "border-t-primary bg-background text-foreground",
            )}>
              <Link
                href={href(doc)}
                aria-current={current ? "page" : undefined}
                title={doc.title}
                onNavigate={doc.id === docId && current ? (event) => event.preventDefault() : undefined}
                className="flex h-full min-w-0 flex-1 items-center gap-2 px-2.5 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className={cn("truncate", current && "font-medium")}>{doc.title}</span>
              </Link>
              {docs.some((open) => open.id === doc.id) ? <button
                type="button"
                aria-label={`Close ${doc.title}`}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => close(doc.id)}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button> : null}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
