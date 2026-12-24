"use client";

import { useEffect, useState } from "react";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";
import { PendingButton } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { prettyBytes } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";
import { useLinkMedia, useMediaList, type FilesTarget } from "@/components/media/hooks";
import { FileThumb } from "./file-thumb";

/** Pick files from the media library and link them here (no copies). */
export function MediaPickerDialog({ target, excludeIds, open, onOpenChange }: { target: FilesTarget; excludeIds: Set<string>; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 p-0 sm:max-w-xl">{open ? <PickerBody target={target} excludeIds={excludeIds} onOpenChange={onOpenChange} /> : null}</DialogContent>
    </Dialog>
  );
}

function PickerBody({ target, excludeIds, onOpenChange }: { target: FilesTarget; excludeIds: Set<string>; onOpenChange: (o: boolean) => void }) {
  const { data: me } = useMe();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const link = useLinkMedia();
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const list = useMediaList({ scope: isAdmin(me) ? "all" : "mine", q: dq || undefined, status: "active", sort: "created_at", dir: "desc" }, !!me);
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => !excludeIds.has(i.id));

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const submit = async () => {
    const ids = [...picked];
    const results = await Promise.allSettled(ids.map((id) => link.mutateAsync({ id, target })));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (ok) toast.success(`${ok} ${ok === 1 ? "file" : "files"} linked`);
    if (failed) toast.error(errorText(failed.reason, "Couldn't link a file"));
    onOpenChange(false);
  };

  return (
    <>
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>Add from media library</DialogTitle>
          <DialogDescription>{isAdmin(me) ? "Reuse any stored file here." : "Reuse one of your uploads here."} No copy is stored.</DialogDescription>
        </DialogHeader>
        <div className="relative px-4">
          <Search className="pointer-events-none absolute top-1/2 left-6.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by file name or note…" className="pl-8" />
        </div>
        <div className="max-h-[50vh] min-h-32 overflow-y-auto border-y px-2 py-2">
          {list.isLoading ? (
            <ul className="grid gap-0.5" role="status" aria-label="Loading files" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 px-2 py-1.5">
                  <Skeleton className="size-9 shrink-0 rounded-md" />
                  <span className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5" style={{ width: `${45 + ((i * 19) % 40)}%` }} />
                    <Skeleton className="h-3 w-24" />
                  </span>
                </li>
              ))}
            </ul>
          ) : !items.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{dq ? "No files match." : "No files yet."}</p>
          ) : (
            <ul className="grid gap-0.5">
              {items.map((i) => {
                const on = picked.has(i.id);
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => toggle(i.id)}
                      aria-pressed={on}
                      className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none", on && "bg-primary/5")}
                    >
                      <FileThumb id={i.id} mime={i.mime} fileName={i.file_name} hasThumb={i.has_thumb} className="size-9" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{i.file_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {prettyBytes(i.size)}
                          {i.used_in[0] ? ` · ${i.used_in[0].key ?? i.used_in[0].title}` : ""}
                        </span>
                      </span>
                      <span className={cn("flex size-5 items-center justify-center rounded-full border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                        {on ? <Check className="size-3" /> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {list.hasNextPage ? (
            <div className="flex justify-center py-2">
              <Button variant="ghost" size="xs" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          ) : null}
        </div>
        <DialogFooter className="px-4 pb-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <PendingButton onClick={submit} disabled={!picked.size} pending={link.isPending}>
            {picked.size ? `Link ${picked.size} ${picked.size === 1 ? "file" : "files"}` : "Link files"}
          </PendingButton>
        </DialogFooter>
    </>
  );
}
