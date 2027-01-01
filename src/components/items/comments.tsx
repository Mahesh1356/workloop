"use client";

import { useRef, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { toast } from "sonner";
import { CornerUpLeft, Link as LinkIcon, MoreHorizontal, Pencil, Reply, Trash2 } from "lucide-react";
import { RichTextEditor, RichTextView, isEmptyDoc, type RichTextEditorProps } from "@/components/editor/rich-text-editor";
import { EditorActions } from "@/components/editor/editor-actions";
import { SystemAvatar, UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMe } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { toPlainText } from "@/lib/shared/tiptap";
import { cn } from "@/lib/utils";
import type { PersonLite } from "@/lib/client/types";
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
  onReply,
  reply = false,
  quote,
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
  /** Shows a Reply button. */
  onReply?: () => void;
  /** Drawn as a compact row inside a thread's box. */
  reply?: boolean;
  /** For a reply that answers another reply: that reply, quoted above the text. */
  quote?: { comment: Comment | null; onOpen: () => void };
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
  const startEdit = () => {
    if (!mine || editing) return;
    setDraft(comment.body);
    setChanged(false);
    setEditing(true);
  };
  // Double-click (or double-tap on a phone) your own comment to edit it, except on links,
  // mentions, images and buttons, which do their own thing.
  const lastTap = useRef(0);
  const onTextTarget = (t: EventTarget) => !(t as HTMLElement).closest?.("a,button,img,[data-type=mention]");
  const copyLink = () => {
    navigator.clipboard?.writeText(`${ticketUrl}#${commentAnchor(comment.id)}`).then(
      () => toast.success("Link to comment copied"),
      () => toast.error("Couldn't copy"),
    );
  };
  return (
    <div
      id={commentAnchor(comment.id)}
      data-highlighted={(reply && highlighted) || undefined}
      className={cn(
        "group relative flex scroll-mt-16",
        reply
          ? "gap-2 px-3 py-2 transition-colors duration-700 data-[highlighted]:bg-accent/60 motion-reduce:transition-none"
          : "gap-2.5 py-2",
      )}
    >
      {comment.author_label === "automation" ? (
        <SystemAvatar size={reply ? "xs" : "sm"} className={cn("relative mt-0.5", !reply && "z-10 ring-4 ring-background")} />
      ) : (
        <UserAvatar user={comment.author} size={reply ? "xs" : "sm"} className={cn("relative mt-0.5", !reply && "z-10 ring-4 ring-background")} />
      )}
      <div
        data-highlighted={(!reply && highlighted) || undefined}
        className={cn(
          "min-w-0 flex-1",
          !reply &&
            "rounded-lg border bg-card shadow-xs transition-[box-shadow,background-color] duration-700 data-[highlighted]:bg-accent/60 data-[highlighted]:ring-2 data-[highlighted]:ring-ring/40 motion-reduce:transition-none",
        )}
      >
        <div className={cn("flex items-center gap-2 text-ui", !reply && "px-3 pt-2")}>
          <span className="font-medium">
            {comment.author_label === "automation" ? `Workloop${comment.author_detail ? ` · ${comment.author_detail}` : ""}` : (comment.author?.display_name ?? "Former member")}
          </span>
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
                  <DropdownMenuItem onSelect={startEdit}>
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
        <div className={reply ? "pt-0.5" : "px-3 pt-1 pb-2.5"}>
          {quote && !editing ? (
            quote.comment ? (
              <button
                type="button"
                onClick={quote.onOpen}
                className="mb-1 flex max-w-full items-center gap-1.5 rounded-md border-l-2 bg-muted/60 py-0.5 pr-2 pl-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Show the reply this answers"
              >
                <CornerUpLeft className="size-3 shrink-0" />
                <span className="shrink-0 font-medium">{quote.comment.author?.display_name ?? "Former member"}</span>
                <span className="truncate">{toPlainText(quote.comment.body, 140) || "Image"}</span>
              </button>
            ) : (
              <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <CornerUpLeft className="size-3" /> Replying to a deleted comment
              </p>
            )
          ) : null}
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
                className="min-h-[3lh] rounded-md border px-2.5 pb-2"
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
            <div
              title={mine ? "Double-click to edit" : undefined}
              onDoubleClick={(e) => {
                if (!onTextTarget(e.target)) return;
                window.getSelection()?.removeAllRanges();
                startEdit();
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== "touch" || !onTextTarget(e.target)) return;
                const now = e.timeStamp;
                if (now - lastTap.current < 350) startEdit();
                lastTap.current = now;
              }}
            >
              <RichTextView value={comment.body} onItemMentionClick={onItemMention} />
            </div>
          )}
          {onReply && !editing ? (
            <button
              type="button"
              onClick={onReply}
              className="mt-1.5 inline-flex items-center gap-1 rounded text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Reply className="size-3.5" /> Reply
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Replies shown before "Show earlier replies" folds the rest away. */
const SHOWN_REPLIES = 3;

/**
 * A comment with its replies in one box under it, oldest first, and the reply box when
 * open. A reply that answers another reply quotes it, so you can tell who answered
 * whom; long threads fold to the latest replies.
 */
export function CommentThread({
  comment,
  replies,
  canReply,
  highlightedId,
  ...card
}: Omit<Parameters<typeof CommentCard>[0], "comment" | "highlighted" | "onReply" | "reply" | "quote"> & {
  comment: Comment;
  replies: Comment[];
  canReply: boolean;
  highlightedId: string | null;
}) {
  const { data: me } = useMe();
  const [replying, setReplying] = useState<{ key: number; to: Comment } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const folded = !expanded && replies.length > SHOWN_REPLIES;
  const hidden = folded ? replies.slice(0, replies.length - (SHOWN_REPLIES - 1)) : [];
  // A linked reply that's folded away opens the thread.
  const showAll = !folded || (!!highlightedId && hidden.some((r) => r.id === highlightedId));
  const shown = showAll ? replies : replies.slice(hidden.length);
  const byId = new Map(replies.map((r) => [r.id, r]));

  const jumpTo = (id: string) => {
    setExpanded(true);
    setFlashId(id);
    requestAnimationFrame(() => document.getElementById(commentAnchor(id))?.scrollIntoView({ behavior: "smooth", block: "center" }));
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 1600);
  };
  const reply = (to: Comment) => setReplying({ key: Date.now(), to });
  const isMark = (id: string) => highlightedId === id || flashId === id;

  return (
    <div>
      <CommentCard {...card} comment={comment} highlighted={isMark(comment.id)} onReply={canReply ? () => reply(comment) : undefined} />
      {replies.length || replying ? (
        <div
          className="mb-1 ml-[34px] divide-y overflow-hidden rounded-lg border bg-card/60"
          role="group"
          aria-label={`Replies to ${comment.author?.display_name ?? "comment"}`}
        >
          {!showAll ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="block w-full px-3 py-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            >
              Show {hidden.length} earlier {hidden.length === 1 ? "reply" : "replies"}
            </button>
          ) : null}
          {shown.map((r) => (
            <CommentCard
              key={r.id}
              {...card}
              comment={r}
              reply
              highlighted={isMark(r.id)}
              onReply={canReply ? () => reply(r) : undefined}
              quote={r.reply_to_id && r.reply_to_id !== comment.id ? { comment: byId.get(r.reply_to_id) ?? null, onOpen: () => jumpTo(r.reply_to_id!) } : undefined}
            />
          ))}
          {replying ? (
            <CommentComposer
              key={replying.key}
              m={card.m}
              onUploadImage={card.onUploadImage}
              parentId={replying.to.id}
              replyTo={replying.to.id === comment.id ? null : replying.to}
              mention={replying.to.id !== comment.id && replying.to.author && replying.to.author.user_id !== me?.user.user_id ? replying.to.author : null}
              onDone={() => setReplying(null)}
              className="px-3 py-2"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function CommentComposer({
  m,
  onUploadImage,
  className,
  parentId,
  mention,
  replyTo,
  onDone,
}: {
  m: Mutations;
  onUploadImage?: UploadImage;
  className?: string;
  /** Set for a reply box: the comment being answered. */
  parentId?: string;
  /** Start the reply with an @mention of this person. */
  mention?: PersonLite | null;
  /** The reply being answered, named above the box (not set when answering the top comment). */
  replyTo?: Comment | null;
  /** A reply box closes after sending or Cancel. */
  onDone?: () => void;
}) {
  const { data: me } = useMe();
  const editorRef = useRef<Editor | null>(null);
  const [doc, setDoc] = useState<JSONContent | null>(null);
  const [focused, setFocused] = useState(false);
  /** Images still uploading: Comment waits for them. */
  const [uploading, setUploading] = useState(false);
  const empty = isEmptyDoc(doc);
  const isReply = !!parentId;
  const start: JSONContent | null = mention
    ? { type: "doc", content: [{ type: "paragraph", content: [{ type: "mention", attrs: { id: mention.user_id, label: mention.display_name, kind: "user" } }, { type: "text", text: " " }] }] }
    : null;
  const send = async () => {
    const body = editorRef.current?.getJSON();
    if (!body || isEmptyDoc(body) || uploading || m.add.isPending) return;
    try {
      await m.add.mutateAsync({ body, parentId });
    } catch {
      return; // toasted by the mutation; keep the draft
    }
    editorRef.current?.commands.clearContent(true);
    setDoc(null);
    onDone?.();
  };
  /** Throw the draft away and leave the box. */
  const cancel = () => {
    if (onDone) return onDone();
    editorRef.current?.commands.clearContent();
    setDoc(null);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <div className={cn("flex", isReply ? "gap-2" : "gap-2.5", className)}>
      <UserAvatar user={me ? { user_id: me.user.user_id, display_name: me.user.display_name, avatar_path: me.user.avatar_path } : null} size={isReply ? "xs" : "sm"} className="mt-1.5" />
      <div
        className={cn("min-w-0 flex-1 rounded-lg border bg-background shadow-xs transition-shadow", focused && "border-ring/60 ring-3 ring-ring/15")}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={() => setFocused(false)}
      >
        {replyTo ? (
          <div className="flex min-w-0 items-center gap-1.5 px-3 pt-2 text-xs text-muted-foreground">
            <CornerUpLeft className="size-3 shrink-0" />
            <span className="shrink-0">
              Replying to <span className="font-medium text-foreground">{replyTo.author?.display_name ?? "Former member"}</span>
            </span>
            <span className="truncate">· {toPlainText(replyTo.body, 140) || "Image"}</span>
          </div>
        ) : null}
        <RichTextEditor
          editorRef={editorRef}
          value={start}
          autoFocus={isReply}
          onChange={setDoc}
          onSubmit={send}
          onUploadImage={onUploadImage}
          onUploadingChange={setUploading}
          toolbar="focus"
          placeholder={isReply ? "Write a reply…" : "Leave a comment… Type / for tables and images, @ to mention, # to link a ticket"}
          className="min-h-[3lh] px-3 pt-2.5"
        />
        <EditorActions
          className="px-3 pt-1 pb-2"
          saveLabel={isReply ? "Reply" : "Comment"}
          canSave={!empty && !uploading}
          saving={m.add.isPending}
          onSave={send}
          onCancel={empty && !isReply ? undefined : cancel}
          note={uploading ? "Uploading images…" : null}
        />
      </div>
    </div>
  );
}
