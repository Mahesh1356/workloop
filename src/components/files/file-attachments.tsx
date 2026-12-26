"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ImageOff,
  Images,
  Link2,
  Link2Off,
  MoreHorizontal,
  Paperclip,
  PencilLine,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { SectionCount, SectionIcon } from "@/components/common/section-icon";
import { toast } from "sonner";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { prettyBytes } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";
import { useAttachedFiles, useSetNotes, useUnlinkMedia, type FilesTarget } from "@/components/media/hooks";
import { NoteDialog, RemoveFilesDialog } from "@/components/media/remove-dialog";
import { StorageHint } from "@/components/media/storage-hint";
import type { AttachedFile } from "@/components/media/types";
import { FileThumb } from "./file-thumb";
import { MediaPickerDialog } from "./media-picker";
import { useUploader } from "./use-uploader";

const fileUrl = (id: string, download = false) => `/api/v1/files/${id}${download ? "?download=1" : ""}`;
const isImage = (f: AttachedFile) => f.mime.startsWith("image/") && f.mime !== "image/svg+xml";

function isEditable(el: EventTarget | null) {
  const n = el as HTMLElement | null;
  return !!n && (n.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(n.tagName) || !!n.closest?.("[contenteditable='true']"));
}

/**
 * Attachments of a ticket or doc: upload (button, drag and drop, paste),
 * thumbnails, image preview, files linked from the media library, and
 * removed files shown with their note instead of a broken link.
 */
export function FileAttachments({ target, canEdit, title = "Attachments", className }: { target: FilesTarget; canEdit: boolean; title?: string; className?: string }) {
  const { data: me } = useMe();
  const q = useAttachedFiles(target);
  const uploadTarget = "workItemId" in target ? { workItemId: target.workItemId } : { docId: target.docId };
  const { jobs, upload, cancel } = useUploader(uploadTarget);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(true);
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AttachedFile | null>(null);
  const [noting, setNoting] = useState<AttachedFile | null>(null);
  const [picking, setPicking] = useState(false);
  const setNotes = useSetNotes();
  const unlink = useUnlinkMedia();

  const files = useMemo(() => {
    const own = q.data?.files ?? [];
    const linked = q.data?.linked ?? [];
    return [...own.filter((f) => !f.deleted_at), ...linked.filter((f) => !f.deleted_at), ...own.filter((f) => f.deleted_at)];
  }, [q.data]);
  const live = files.filter((f) => !f.deleted_at);
  const images = live.filter(isImage);
  const exclude = useMemo(() => new Set(files.map((f) => f.id)), [files]);
  const rowBusy = (f: AttachedFile) =>
    (unlink.isPending && unlink.variables?.id === f.id && unlink.variables.linkId === f.link_id) || (setNotes.isPending && !!setNotes.variables?.ids.includes(f.id));
  const canManage = (f: AttachedFile) => !!me && (f.uploaded_by === me.user.user_id || isAdmin(me));

  // Paste images or files anywhere on the page (outside text fields) while this list is shown.
  useEffect(() => {
    if (!canEdit) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target) || !root.current?.isConnected) return;
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (!pasted.length) return;
      e.preventDefault();
      setOpen(true);
      void upload(pasted);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [canEdit, upload]);

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      setDrag(false);
      if (!canEdit) return;
      const dropped = Array.from(e.dataTransfer.files ?? []);
      if (dropped.length) {
        setOpen(true);
        void upload(dropped);
      }
    },
    [canEdit, upload],
  );

  const count = live.length;

  return (
    <section
      ref={root}
      data-testid="section-attachments"
      className={cn("relative border-t pt-4", className)}
      onDragOver={(e) => {
        if (!canEdit || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      }}
      onDrop={onDrop}
    >
      <div className="mb-2 flex items-center gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 text-ui font-medium text-foreground">
          <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <SectionIcon title={title} />
          {title}
          {count ? <SectionCount title={title} count={count} /> : null}
        </button>
        {canEdit ? <StorageHint kind="attachment" /> : null}
        {canEdit ? (
          <div className="ml-auto flex items-center">
            <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => input.current?.click()}>
              <Paperclip /> Attach
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="text-muted-foreground" aria-label="More ways to attach">
                  <Plus />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => input.current?.click()}>
                  <UploadCloud /> Upload files
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setPicking(true)}>
                  <Images /> Add from media library
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) void upload(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        ) : null}
      </div>

      {open ? (
        <div className="space-y-2">
          {jobs.length ? (
            <ul className="grid gap-2">
              {jobs.map((j) => (
                <li key={j.key} className={cn("flex items-center gap-2.5 rounded-lg border p-2 text-sm", j.error && "border-destructive/40 bg-destructive/5")}>
                  {j.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={j.previewUrl} alt="" className="size-10 shrink-0 rounded-md border object-cover opacity-70" />
                  ) : (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <UploadCloud className="size-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{j.name}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{j.error ? "Failed" : `${j.pct}%`}</span>
                    </div>
                    {j.error ? <p className="truncate text-xs text-destructive">{j.error}</p> : <Progress value={j.pct} className="mt-1.5 h-1" />}
                  </div>
                  <Button variant="ghost" size="icon-xs" className="text-muted-foreground" onClick={() => cancel(j.key)} aria-label={j.error ? "Dismiss" : "Cancel upload"}>
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          {q.isLoading ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : files.length ? (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {files.map((f) =>
                f.deleted_at ? (
                  <li key={f.id} className="flex items-center gap-2.5 rounded-lg border border-dashed bg-muted/20 p-2 text-sm">
                    <FileThumb id={f.id} mime={f.mime} fileName={f.file_name} hasThumb={false} deleted />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-muted-foreground">
                        {f.mime.startsWith("image/") ? "Image removed" : "File removed"}
                        {f.note ? <span className="font-normal">: {f.note}</span> : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground/80">
                        <span className="line-through">{f.file_name}</span> · {prettyBytes(f.size)}
                      </p>
                    </div>
                  </li>
                ) : (
                  <li
                    key={`${f.id}-${f.link_id ?? "own"}`}
                    {...pendingProps(rowBusy(f))}
                    className={cn("group relative flex items-center gap-2.5 rounded-lg border p-2 text-sm transition-colors hover:bg-accent/40", pendingClass(rowBusy(f)))}
                  >
                    <button
                      type="button"
                      className="shrink-0 rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      onClick={() => (isImage(f) ? setPreview(f.id) : window.open(fileUrl(f.id), "_blank", "noopener"))}
                      aria-label={`Open ${f.file_name}`}
                    >
                      <FileThumb id={f.id} mime={f.mime} fileName={f.file_name} hasThumb={!!f.thumb_path} />
                    </button>
                    <a
                      href={fileUrl(f.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (isImage(f)) {
                          e.preventDefault();
                          setPreview(f.id);
                        }
                      }}
                      className="min-w-0 flex-1"
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium">{f.file_name}</span>
                        <PendingDot show={rowBusy(f)} />
                        {f.link_id ? (
                          <Badge variant="secondary" className="h-4 shrink-0 gap-0.5 px-1 text-3xs">
                            <Link2 className="size-2.5" /> Linked
                          </Badge>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {prettyBytes(f.size)} · {relativeTime(f.created_at)}
                        {f.note ? ` · ${f.note}` : ""}
                      </span>
                    </a>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="text-muted-foreground opacity-100 sm:opacity-0 sm:group-hover:opacity-100 data-[state=open]:opacity-100 sm:focus-visible:opacity-100"
                          aria-label={`Actions for ${f.file_name}`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem asChild>
                          <a href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer">
                            <ExternalLink /> Open in new tab
                          </a>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <a href={fileUrl(f.id, true)}>
                            <Download /> Download
                          </a>
                        </DropdownMenuItem>
                        {canManage(f) ? (
                          <DropdownMenuItem onSelect={() => setNoting(f)}>
                            <PencilLine /> {f.note ? "Edit note" : "Add note"}
                          </DropdownMenuItem>
                        ) : null}
                        {canEdit && f.link_id ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() =>
                                unlink.mutate({ id: f.id, linkId: f.link_id! }, { onSuccess: () => toast.success("Unlinked. The file is still in the media library.") })
                              }
                            >
                              <Link2Off /> Unlink from here
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        {canManage(f) && !f.link_id ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(f)}>
                              <Trash2 /> Remove file
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ),
              )}
            </ul>
          ) : !jobs.length ? (
            canEdit ? (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center text-ui text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent/30"
              >
                <UploadCloud className="size-5" />
                <span>
                  <span className="font-medium text-foreground">Drop files</span>, paste a screenshot, or click to attach
                </span>
                <span className="text-xs">Images are compressed automatically · files up to 50 MB · no videos (paste a link)</span>
              </button>
            ) : (
              <p className="text-ui text-muted-foreground">No files yet.</p>
            )
          ) : null}
        </div>
      ) : null}

      {drag ? (
        <div className="pointer-events-none absolute inset-0 top-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary/60 bg-background/85 backdrop-blur-[1px]">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <UploadCloud className="size-4" /> Drop to attach
          </p>
        </div>
      ) : null}

      <ImagePreview images={images} id={preview} onChange={setPreview} />
      <RemoveFilesDialog files={removing ? [removing] : []} open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} />
      <NoteDialog
        ids={noting ? [noting.id] : []}
        initial={noting?.note}
        open={!!noting}
        onOpenChange={(o) => !o && setNoting(null)}
        pending={setNotes.isPending}
        onSave={(note) => noting && setNotes.mutate({ ids: [noting.id], note }, { onSuccess: () => (setNoting(null), toast.success("Note saved")) })}
      />
      {canEdit ? <MediaPickerDialog target={target} excludeIds={exclude} open={picking} onOpenChange={setPicking} /> : null}
    </section>
  );
}

/** Full-size image viewer with previous / next. */
function ImagePreview({ images, id, onChange }: { images: AttachedFile[]; id: string | null; onChange: (id: string | null) => void }) {
  const idx = images.findIndex((i) => i.id === id);
  const cur = idx >= 0 ? images[idx] : null;
  const go = useCallback((d: number) => images.length && onChange(images[(idx + d + images.length) % images.length]!.id), [images, idx, onChange]);
  useEffect(() => {
    if (!cur) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cur, go]);
  return (
    <Dialog open={!!cur} onOpenChange={(o) => !o && onChange(null)}>
      <DialogContent className="max-w-[min(96vw,1200px)] gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,1200px)]" showCloseButton={false}>
        {cur ? (
          <>
            <div className="flex items-center gap-2 border-b px-3 py-2">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-sm">{cur.file_name}</DialogTitle>
                <DialogDescription className="truncate text-xs">
                  {prettyBytes(cur.size)}
                  {cur.width && cur.height ? ` · ${cur.width}×${cur.height}` : ""}
                  {cur.note ? ` · ${cur.note}` : ""}
                </DialogDescription>
              </div>
              <Button variant="ghost" size="icon-sm" asChild aria-label="Download">
                <a href={fileUrl(cur.id, true)}>
                  <Download />
                </a>
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label="Close">
                <X />
              </Button>
            </div>
            <div className="relative flex max-h-[80vh] min-h-48 items-center justify-center bg-muted/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={cur.id} src={fileUrl(cur.id)} alt={cur.note ?? cur.file_name} className="max-h-[80vh] max-w-full object-contain" />
              {images.length > 1 ? (
                <>
                  <Button variant="secondary" size="icon-sm" className="absolute left-2 rounded-full shadow" onClick={() => go(-1)} aria-label="Previous image">
                    <ChevronLeft />
                  </Button>
                  <Button variant="secondary" size="icon-sm" className="absolute right-2 rounded-full shadow" onClick={() => go(1)} aria-label="Next image">
                    <ChevronRight />
                  </Button>
                </>
              ) : null}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <ImageOff className="size-4" /> Image not available
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
