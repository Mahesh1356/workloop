"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/client/upload";
import { usePeople } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { ActivityRow, activityLines, type ActivityLine } from "../activity";
import { CommentComposer, CommentThread, commentAnchor, commentIdFromHash } from "../comments";
import { useCommentMutations, useOlderActivity } from "../hooks";
import { Section } from "../relations";
import type { Activity, Comment, ItemDetail, ProjectMeta } from "../types";
import type { Props } from "./main";

export type Entry = { kind: "comment"; at: string; comment: Comment; replies: Comment[] } | { kind: "activity"; at: string; line: ActivityLine };

export function Timeline({ detail, meta, canModerate, canComment, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; canModerate: boolean; canComment: boolean; onOpen: Props["onOpen"] }) {
  const { item } = detail;
  const { data: people } = usePeople();
  const m = useCommentMutations(item.project_key, item.number, item.id);
  const ticketUrl = `${siteOrigin()}/p/${item.project_key}/items/${item.number}`;
  // Images in comments are stored as the ticket's attachments, like images in the description.
  const uploadImage = async (file: File) => {
    const up = await uploadFile(file, { workItemId: item.id });
    return { src: up.url, fileId: up.id };
  };
  const older = useOlderActivity(item.id);
  const [extra, setExtra] = useState<Activity[]>([]);
  const [hasMore, setHasMore] = useState(detail.activity_has_more);
  const [chosenFilter, setFilter] = useState<"all" | "comments" | "activity">("all");

  // A link to one comment (…/items/12#comment-<id>): scroll to it and mark it for a moment.
  // Only the ticket the address belongs to reacts (not another ticket open in the side panel).
  // The address is read with useSyncExternalStore, which checks it again when it starts
  // listening, so a #comment change made while the page was still loading isn't missed.
  const hash = useSyncExternalStore(subscribeToHash, readHash, noHash);
  const onThisTicket = typeof window !== "undefined" && window.location.pathname === `/p/${item.project_key}/items/${item.number}`;
  const linked = onThisTicket ? commentIdFromHash(hash) : null;
  // The link that has had its moment; it stays in the address but isn't marked again.
  const [shown, setShown] = useState<string | null>(null);
  const target = linked && linked !== shown ? linked : null;
  const targetFound = !!target && detail.comments.some((c) => c.id === target);
  // Comments are hidden under the "Activity" filter; show them while pointing at one.
  const filter = targetFound && chosenFilter === "activity" ? "all" : chosenFilter;
  useEffect(() => {
    if (!target) return;
    if (!targetFound) {
      toast.info("That comment isn't here any more", { description: "It may have been deleted." });
      const t = setTimeout(() => setShown(target), 0);
      return () => clearTimeout(t);
    }
    const frame = requestAnimationFrame(() =>
      document.getElementById(commentAnchor(target))?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
    const t = setTimeout(() => setShown(target), 3000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(t);
    };
  }, [target, targetFound]);

  const entries = useMemo(() => {
    const ctx = { meta, people };
    const seen = new Set<string>();
    const acts = [...detail.activity, ...extra].filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
    // Replies sit under their comment, oldest first. A reply whose comment was deleted
    // stands on its own.
    const ids = new Set(detail.comments.map((c) => c.id));
    const replies = new Map<string, Comment[]>();
    for (const c of detail.comments) {
      if (c.parent_id && ids.has(c.parent_id)) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
    }
    const byTime = (a: { created_at: string }, b: { created_at: string }) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);
    const list: Entry[] = [
      ...(filter !== "activity"
        ? detail.comments
            .filter((c) => !c.parent_id || !ids.has(c.parent_id))
            .map((c) => ({ kind: "comment" as const, at: c.created_at, comment: c, replies: (replies.get(c.id) ?? []).sort(byTime) }))
        : []),
      ...(filter !== "comments" ? acts.flatMap((a) => activityLines(a, ctx)).map((line) => ({ kind: "activity" as const, at: line.at, line })) : []),
    ];
    // Newest first (WL-13): the latest change or comment is at the top, under the comment box.
    return list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }, [detail.activity, detail.comments, extra, meta, people, filter]);

  const openByLabel = (label: string) => {
    const mm = /^([A-Z][A-Z0-9]{1,5})-(\d+)$/.exec(label);
    if (mm) onOpen(mm[1]!, Number(mm[2]));
  };

  const loadOlder = async () => {
    const all = [...detail.activity, ...extra];
    const last = all[all.length - 1];
    if (!last) return;
    const r = await older.mutateAsync(last.created_at);
    setExtra((e) => [...e, ...r.activity]);
    setHasMore(r.has_more);
  };

  return (
    <Section
      title="Activity"
      actions={
        <div className="flex rounded-md border p-0.5 text-xs">
          {(["all", "comments", "activity"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn("rounded px-2 py-0.5 capitalize transition-colors", filter === f ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f}
            </button>
          ))}
        </div>
      }
    >
      {canComment ? <CommentComposer m={m} onUploadImage={uploadImage} className="mb-3" /> : null}
      <div className="relative">
        <div className="absolute top-2 bottom-2 left-[11px] w-px bg-border" aria-hidden />
        {entries.length === 0 ? <p className="relative bg-background py-2 pl-8 text-ui text-muted-foreground">No {filter === "all" ? "activity" : filter} yet.</p> : null}
        {entries.map((e) =>
          e.kind === "comment" ? (
            <CommentThread
              key={`c-${e.comment.id}`}
              comment={e.comment}
              replies={e.replies}
              m={m}
              canModerate={canModerate}
              canReply={canComment}
              onItemMention={openByLabel}
              onUploadImage={uploadImage}
              ticketUrl={ticketUrl}
              highlightedId={targetFound ? target : null}
            />
          ) : (
            <ActivityRow key={`a-${e.line.id}`} line={e.line} people={people} />
          ),
        )}
      </div>
      {hasMore && filter !== "comments" ? (
        <Button variant="ghost" size="xs" className="mt-1 text-muted-foreground" onClick={loadOlder} disabled={older.isPending}>
          {older.isPending ? "Loading…" : "Show older activity"}
        </Button>
      ) : null}
    </Section>
  );
}

// The address's #… part, for comment links. Back and forward fire popstate, not hashchange.
export function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}
export const readHash = () => window.location.hash;
export const noHash = () => "";
