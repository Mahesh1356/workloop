"use client";

import { useRef, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { RichTextEditor, RichTextView, isEmptyDoc } from "@/components/editor/rich-text-editor";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { Kbd } from "@/components/ui/kbd";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMe } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import type { Comment } from "./types";
import type { useCommentMutations } from "./hooks";

type Mutations = ReturnType<typeof useCommentMutations>;

export function CommentCard({ comment, m, canModerate, onItemMention }: { comment: Comment; m: Mutations; canModerate: boolean; onItemMention: (label: string) => void }) {
  const { data: me } = useMe();
  const mine = me?.user.user_id === comment.author_id;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<JSONContent>(comment.body);
  const save = async () => {
    if (isEmptyDoc(draft)) return;
    try {
      await m.edit.mutateAsync({ id: comment.id, body: draft, version: comment.version });
      setEditing(false);
    } catch {
      /* toasted by the mutation */
    }
  };
  return (
    <div className="group relative flex gap-2.5 py-2">
      <UserAvatar user={comment.author} size="sm" className="relative z-10 mt-0.5 ring-4 ring-background" />
      <div className="min-w-0 flex-1 rounded-lg border bg-card shadow-xs">
        <div className="flex items-center gap-2 px-3 pt-2 text-[13px]">
          <span className="font-medium">{comment.author?.display_name ?? "Former member"}</span>
          <time dateTime={comment.created_at} title={formatMoment(comment.created_at)} className="text-muted-foreground">
            {relativeTime(comment.created_at)}
          </time>
          {comment.edited_at ? <span className="text-xs text-muted-foreground" title={formatMoment(comment.edited_at)}>(edited)</span> : null}
          {(mine || canModerate) && !editing ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="ml-auto opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label="Comment actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {mine ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setDraft(comment.body);
                      setEditing(true);
                    }}
                  >
                    <Pencil /> Edit
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem variant="destructive" onSelect={() => m.remove.mutate(comment.id)}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div className="px-3 pt-1 pb-2.5">
          {editing ? (
            <div className="space-y-2">
              <RichTextEditor value={comment.body} onChange={setDraft} onSubmit={save} autoFocus className="min-h-16 rounded-md border px-2.5 py-2" />
              <div className="flex justify-end gap-2">
                <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <PendingButton size="xs" onClick={save} pending={m.edit.isPending} disabled={isEmptyDoc(draft)}>
                  Save
                </PendingButton>
              </div>
            </div>
          ) : (
            <RichTextView value={comment.body} onItemMentionClick={onItemMention} />
          )}
        </div>
      </div>
    </div>
  );
}

export function CommentComposer({ m, className }: { m: Mutations; className?: string }) {
  const { data: me } = useMe();
  const editorRef = useRef<Editor | null>(null);
  const [doc, setDoc] = useState<JSONContent | null>(null);
  const [focused, setFocused] = useState(false);
  const empty = isEmptyDoc(doc);
  const send = async () => {
    const body = editorRef.current?.getJSON();
    if (!body || isEmptyDoc(body)) return;
    try {
      await m.add.mutateAsync(body);
    } catch {
      return; // toasted by the mutation; keep the draft
    }
    editorRef.current?.commands.clearContent(true);
    setDoc(null);
  };
  return (
    <div className={cn("flex gap-2.5", className)}>
      <UserAvatar user={me ? { user_id: me.user.user_id, display_name: me.user.display_name, avatar_path: me.user.avatar_path } : null} size="sm" className="mt-1.5" />
      <div
        className={cn("min-w-0 flex-1 rounded-lg border bg-background shadow-xs transition-shadow", focused && "border-ring/60 ring-3 ring-ring/15")}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={() => setFocused(false)}
      >
        <RichTextEditor
          editorRef={editorRef}
          onChange={setDoc}
          onSubmit={send}
          placeholder="Leave a comment… @ to mention, # to link a ticket"
          className="px-3 pt-2.5"
          contentClassName="min-h-10"
        />
        <div className="flex items-center justify-end gap-2 px-2 pt-1 pb-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            <Kbd>⌘</Kbd> <Kbd>Enter</Kbd> to send
          </span>
          <PendingButton size="xs" onClick={send} pending={m.add.isPending} disabled={empty}>
            Comment
          </PendingButton>
        </div>
      </div>
    </div>
  );
}
