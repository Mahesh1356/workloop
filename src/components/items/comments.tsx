"use client";

import { useRef, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { toast } from "sonner";
import { Link as LinkIcon, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { RichTextEditor, RichTextView, isEmptyDoc, type RichTextEditorProps } from "@/components/editor/rich-text-editor";
import { EditorActions } from "@/components/editor/editor-actions";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMe } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import type { Comment } from "./types";
import type { useCommentMutations } from "./hooks";

type Mutations = ReturnType<typeof useCommentMutations>;
type UploadImage = RichTextEditorProps["onUploadImage"];

/** The part of a ticket address that points at one comment: `#comment-<id>`. */
export const commentAnchor = (id: string) => `comment-${id}`;

/** The comment id in the page address (`#comment-<id>`), or null. */
export function commentIdFromHash(hash: string): string | null {
  return /^#comment-([0-9a-f-]{36})$/i.exec(hash)?.[1]?.toLowerCase() ?? null;
}

export function CommentCard({
  comment,
  m,
  canModerate,
  onItemMention,
  onUploadImage,
  ticketUrl,
  highlighted = false,
}: {
  comment: Comment;
  m: Mutations;
  canModerate: boolean;
  onItemMention: (label: string) => void;
  onUploadImage?: UploadImage;
  /** The ticket's full address; the comment's link adds `#comment-<id>`. */
  ticketUrl: string;
  /** Briefly marked when someone opened a link to this comment. */
  highlighted?: boolean;
}) {
  const { data: me } = useMe();
  const mine = me?.user.user_id === comment.author_id;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<JSONContent>(comment.body);
  /** True when the draft differs from the saved comment. */
  const [changed, setChanged] = useState(false);
  /** Images still uploading: Save waits for them. */
  const [uploading, setUploading] = useState(false);
  const canSave = changed && !uploading && !isEmptyDoc(draft);
  const save = async () => {
    if (!canSave || m.edit.isPending) return;
    try {
      await m.edit.mutateAsync({ id: comment.id, body: draft, version: comment.version });
      setEditing(false);
    } catch {
      /* toasted by the mutation */
    }
  };
  const copyLink = () => {
    navigator.clipboard?.writeText(`${ticketUrl}#${commentAnchor(comment.id)}`).then(
      () => toast.success("Link to comment copied"),
      () => toast.error("Couldn't copy"),
    );
  };
  return (
    <div id={commentAnchor(comment.id)} className="group relative flex scroll-mt-16 gap-2.5 py-2">
      <UserAvatar user={comment.author} size="sm" className="relative z-10 mt-0.5 ring-4 ring-background" />
      <div
        data-highlighted={highlighted || undefined}
        className="min-w-0 flex-1 rounded-lg border bg-card shadow-xs transition-[box-shadow,background-color] duration-700 data-[highlighted]:bg-accent/60 data-[highlighted]:ring-2 data-[highlighted]:ring-ring/40 motion-reduce:transition-none"
      >
        <div className="flex items-center gap-2 px-3 pt-2 text-[13px]">
          <span className="font-medium">{comment.author?.display_name ?? "Former member"}</span>
          <time dateTime={comment.created_at} title={formatMoment(comment.created_at)} className="text-muted-foreground">
            {relativeTime(comment.created_at)}
          </time>
          {comment.edited_at ? <span className="text-xs text-muted-foreground" title={formatMoment(comment.edited_at)}>(edited)</span> : null}
          {!editing ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="ml-auto opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label="Comment actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={copyLink}>
                  <LinkIcon /> Copy link
                </DropdownMenuItem>
                {mine || canModerate ? <DropdownMenuSeparator /> : null}
                {mine ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setDraft(comment.body);
                      setChanged(false);
                      setEditing(true);
                    }}
                  >
                    <Pencil /> Edit
                  </DropdownMenuItem>
                ) : null}
                {mine || canModerate ? (
                  <DropdownMenuItem variant="destructive" onSelect={() => m.remove.mutate(comment.id)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div className="px-3 pt-1 pb-2.5">
          {editing ? (
            <div className="space-y-2">
              <RichTextEditor
                value={comment.body}
                onChange={(json, _editor, c) => {
                  setDraft(json);
                  setChanged(c);
                }}
                onSubmit={save}
                onUploadImage={onUploadImage}
                onUploadingChange={setUploading}
                toolbar="fixed"
                autoFocus
                className="min-h-16 rounded-md border px-2.5 pb-2"
              />
              <EditorActions
                canSave={canSave}
                saving={m.edit.isPending}
                onSave={save}
                onCancel={() => setEditing(false)}
                note={uploading ? "Uploading images…" : null}
              />
            </div>
          ) : (
            <RichTextView value={comment.body} onItemMentionClick={onItemMention} />
          )}
        </div>
      </div>
    </div>
  );
}

export function CommentComposer({ m, onUploadImage, className }: { m: Mutations; onUploadImage?: UploadImage; className?: string }) {
  const { data: me } = useMe();
  const editorRef = useRef<Editor | null>(null);
  const [doc, setDoc] = useState<JSONContent | null>(null);
  const [focused, setFocused] = useState(false);
  /** Images still uploading: Comment waits for them. */
  const [uploading, setUploading] = useState(false);
  const empty = isEmptyDoc(doc);
  const send = async () => {
    const body = editorRef.current?.getJSON();
    if (!body || isEmptyDoc(body) || uploading || m.add.isPending) return;
    try {
      await m.add.mutateAsync(body);
    } catch {
      return; // toasted by the mutation; keep the draft
    }
    editorRef.current?.commands.clearContent(true);
    setDoc(null);
  };
  /** Throw the draft away and leave the box. */
  const cancel = () => {
    editorRef.current?.commands.clearContent();
    setDoc(null);
    (document.activeElement as HTMLElement | null)?.blur();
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
          onUploadImage={onUploadImage}
          onUploadingChange={setUploading}
          toolbar="focus"
          placeholder="Leave a comment… Type / for tables and images, @ to mention, # to link a ticket"
          className="px-3 pt-2.5"
          contentClassName="min-h-10"
        />
        <EditorActions
          className="px-3 pt-1 pb-2"
          saveLabel="Comment"
          canSave={!empty && !uploading}
          saving={m.add.isPending}
          onSave={send}
          onCancel={empty ? undefined : cancel}
          note={uploading ? "Uploading images…" : null}
        />
      </div>
    </div>
  );
}
