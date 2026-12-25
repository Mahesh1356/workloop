"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { prettyBytes } from "@/lib/shared/file-rules";
import { useDeleteMedia } from "./hooks";
import { usedInHref, type UsedIn } from "./types";
import { UsedInIcon, UsedInLabel, usedInText } from "./used-in";

export type RemovableFile = { id: string; file_name: string; size: number; note?: string | null; used_in?: UsedIn[] };

/**
 * Remove one or many files. The files leave storage for good; each keeps a
 * small record with its name and the optional note, so tickets and docs show
 * "Image removed: <note>" instead of a broken link.
 */
export function RemoveFilesDialog({
  files,
  open,
  onOpenChange,
  onDone,
}: {
  files: RemovableFile[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone?: (deleted: string[]) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">{open && files.length ? <RemoveBody files={files} onOpenChange={onOpenChange} onDone={onDone} /> : null}</DialogContent>
    </Dialog>
  );
}

function RemoveBody({ files, onOpenChange, onDone }: { files: RemovableFile[]; onOpenChange: (o: boolean) => void; onDone?: (deleted: string[]) => void }) {
  const [note, setNote] = useState(files.length === 1 ? (files[0]?.note ?? "") : "");
  const del = useDeleteMedia();
  const single = files.length === 1;
  const total = files.reduce((s, f) => s + Number(f.size), 0);
  const places = useMemo(() => {
    const m = new Map<string, UsedIn & { count: number }>();
    for (const f of files)
      for (const u of f.used_in ?? []) {
        const k = `${u.type}:${u.id}`;
        const cur = m.get(k);
        if (cur) cur.count += 1;
        else m.set(k, { ...u, count: 1 });
      }
    return [...m.values()];
  }, [files]);

  const submit = () =>
    del.mutate(
      { ids: files.map((f) => f.id), note: note.trim() || null },
      {
        onSuccess: (r) => {
          const n = r.deleted.length;
          if (n) toast.success(`${n === 1 ? "File" : `${n} files`} removed · ${prettyBytes(r.freed_bytes)} freed`);
          if (r.skipped.length) toast.warning(`${r.skipped.length} ${r.skipped.length === 1 ? "file was" : "files were"} skipped: only the uploader or an admin can remove them.`);
          onOpenChange(false);
          onDone?.(r.deleted);
        },
        onError: (e) => toast.error(errorText(e, "Couldn't remove")),
      },
    );

  return (
    <>
        <DialogHeader>
          <DialogTitle>{single ? `Remove “${files[0]?.file_name}”?` : `Remove ${files.length} files?`}</DialogTitle>
          <DialogDescription>
            {single ? "The file is deleted from storage" : `${files.length} files (${prettyBytes(total)}) are deleted from storage`} and can’t be
            restored. Tickets and docs keep a short note in its place.
          </DialogDescription>
        </DialogHeader>

        {!single || places.length ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-[13px]">
            <p className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-3.5" />
              {single ? `${prettyBytes(total)} will be freed` : `${files.length} files · ${prettyBytes(total)} will be freed`}
            </p>
            {places.length ? (
              <>
                <p className="mt-2 text-xs text-muted-foreground">These will lose {single ? "it" : "files"}:</p>
                <ul className="mt-1 max-h-36 space-y-1 overflow-y-auto pr-1">
                  {places.slice(0, 30).map((u) => (
                    <li key={`${u.type}:${u.id}`} className="flex items-center gap-1.5 text-xs">
                      <UsedInIcon u={u} />
                      {/* Opens in a new tab so the dialog and the selection stay as they are. */}
                      <Link
                        href={usedInHref(u)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${usedInText(u)} in a new tab`}
                        className="group/open flex min-w-0 items-center gap-1 hover:underline"
                      >
                        <UsedInLabel u={u} />
                        <ExternalLink className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/open:opacity-100" aria-hidden />
                      </Link>
                      {u.count > 1 ? <span className="ml-auto shrink-0 text-muted-foreground">{u.count} files</span> : null}
                    </li>
                  ))}
                  {places.length > 30 ? <li className="text-xs text-muted-foreground">and {places.length - 30} more</li> : null}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor="remove-note">
            What was {single ? "it" : "in them"}? <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="remove-note"
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 500))}
            placeholder={single ? "e.g. Screenshot of the login error before the fix" : "e.g. Old design exports from the Q3 launch"}
            rows={2}
            className="resize-none text-sm"
          />
          <p className="text-xs text-muted-foreground">Shown instead of the file, like alt text, so history still makes sense.</p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <PendingButton variant="destructive" onClick={submit} pending={del.isPending} disabled={!files.length}>
            {del.isPending ? "Removing…" : single ? "Remove file" : `Remove ${files.length} files`}
          </PendingButton>
        </DialogFooter>
    </>
  );
}

/** Edit the note on one or many files. */
export function NoteDialog({
  ids,
  initial,
  open,
  onOpenChange,
  onSave,
  pending,
}: {
  ids: string[];
  initial?: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (note: string | null) => void;
  pending?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <NoteBody ids={ids} initial={initial} onCancel={() => onOpenChange(false)} onSave={onSave} pending={pending} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NoteBody({ ids, initial, onCancel, onSave, pending }: { ids: string[]; initial?: string | null; onCancel: () => void; onSave: (note: string | null) => void; pending?: boolean }) {
  const [note, setNote] = useState(initial ?? "");
  return (
    <>
        <DialogHeader>
          <DialogTitle>{ids.length > 1 ? `Note for ${ids.length} files` : "File note"}</DialogTitle>
          <DialogDescription>A short description, like alt text. It stays even if the file is removed later.</DialogDescription>
        </DialogHeader>
        <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3} className="resize-none text-sm" placeholder="What is this file?" autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onSave(note.trim() || null)} disabled={pending}>
            Save note
          </Button>
        </DialogFooter>
    </>
  );
}
