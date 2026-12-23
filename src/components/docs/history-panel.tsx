"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, format } from "date-fns";
import { toast } from "sonner";
import { History, Pencil, RotateCcw, Tag } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/common/user-avatar";
import { get, patch, post } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { docKeys, useVersions } from "./hooks";
import { DocView } from "./doc-view";
import type { DocVersion } from "./types";
import type { JSONContent } from "@tiptap/react";

type RestoreResult = { update: string; title: string; version: number };

/** Version history: list, preview, name, restore (restoring adds a new version). */
export function HistoryPanel({
  docId,
  open,
  onOpenChange,
  canEdit,
  onRestored,
}: {
  docId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  canEdit: boolean;
  onRestored: (r: RestoreResult) => void;
}) {
  const qc = useQueryClient();
  const { data, isPending } = useVersions(docId, open);
  const versions = data?.versions ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | "new" | null>(null);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<DocVersion | null>(null);
  const sel = selected ?? versions[0]?.id ?? null;

  const preview = useQuery({
    queryKey: docKeys.version(docId, sel ?? ""),
    queryFn: ({ signal }) => get<{ version: DocVersion & { content: JSONContent | null } }>(`/docs/${docId}/versions/${sel}`, signal).then((r) => r.version),
    enabled: open && !!sel,
    staleTime: 60_000,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: docKeys.versions(docId) });
  const saveName = useMutation({
    mutationFn: (v: { id: string | "new"; name: string }) =>
      v.id === "new" ? post(`/docs/${docId}/versions`, { name: v.name }) : patch(`/docs/${docId}/versions/${v.id}`, { name: v.name || null }),
    onSuccess: () => {
      setNaming(null);
      void refresh();
      toast.success("Version named");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't name the version")),
  });
  const restore = useMutation({
    mutationFn: (id: string) => post<RestoreResult>(`/docs/${docId}/versions/${id}/restore`),
    onSuccess: (r) => {
      onRestored(r);
      setSelected(null);
      void refresh();
      toast.success("Version restored", { description: "Earlier versions are still in the history." });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't restore the version")),
  });

  const label = (v: DocVersion) => v.name ?? (v.restored_from ? "Restored version" : format(new Date(v.created_at), "MMM d, p"));
  const span = (v: DocVersion) => {
    const a = new Date(v.created_at);
    const b = new Date(v.updated_at);
    return b.getTime() - a.getTime() > 60_000 ? `${format(a, "PPp")} – ${format(b, "p")}` : format(a, "PPp");
  };
  const restoredFrom = (v: DocVersion) => versions.find((x) => x.id === v.restored_from);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-3xl">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2"><History className="size-4" /> Version history</SheetTitle>
          <SheetDescription>A snapshot is kept every few minutes for each person editing. Restoring never deletes history.</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="flex max-h-[40svh] shrink-0 flex-col border-b md:max-h-none md:w-72 md:border-r md:border-b-0">
            {canEdit ? (
              <div className="border-b p-2">
                {naming === "new" ? (
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (name.trim()) saveName.mutate({ id: "new", name: name.trim() });
                    }}
                  >
                    <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spec approved" maxLength={120} className="h-8" />
                    <PendingButton size="sm" type="submit" disabled={!name.trim()} pending={saveName.isPending}>Save</PendingButton>
                  </form>
                ) : (
                  <Button variant="outline" size="sm" className="w-full" onClick={() => { setName(""); setNaming("new"); }}>
                    <Tag /> Name the current version
                  </Button>
                )}
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {isPending ? (
                <div className="space-y-2 p-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11" />)}</div>
              ) : versions.length === 0 ? (
                <p className="p-4 text-center text-sm text-muted-foreground">No versions yet. They appear as the page is edited.</p>
              ) : (
                <ul className="space-y-0.5">
                  {versions.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(v.id)}
                        className={cn("flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-accent/60", sel === v.id && "bg-accent")}
                      >
                        <UserAvatar user={v.author} size="xs" className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className={cn("truncate text-sm", v.name ? "font-medium" : "")}>{label(v)}</span>
                            {v.name ? <Badge variant="secondary" className="h-4 px-1 text-[10px]">Named</Badge> : null}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {v.author?.display_name ?? "Someone"} · {formatDistanceToNow(new Date(v.updated_at), { addSuffix: true })}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {sel ? (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
                  {(() => {
                    const v = versions.find((x) => x.id === sel);
                    if (!v) return null;
                    const from = restoredFrom(v);
                    return (
                      <div className="min-w-0 flex-1">
                        {naming === v.id ? (
                          <form
                            className="flex gap-1.5"
                            onSubmit={(e) => {
                              e.preventDefault();
                              saveName.mutate({ id: v.id, name: name.trim() });
                            }}
                          >
                            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Version name" maxLength={120} className="h-8" />
                            <PendingButton size="sm" type="submit" pending={saveName.isPending}>Save</PendingButton>
                            <Button size="sm" type="button" variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
                          </form>
                        ) : (
                          <>
                            <div className="truncate text-sm font-medium">{label(v)}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {v.author?.display_name ?? "Someone"} · {span(v)}
                              {from ? ` · restored from “${label(from)}”` : ""}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                  {canEdit && naming === null ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setName(versions.find((x) => x.id === sel)?.name ?? "");
                          setNaming(sel);
                        }}
                      >
                        <Pencil /> Name
                      </Button>
                      <Button size="sm" onClick={() => setConfirm(versions.find((x) => x.id === sel) ?? null)} disabled={restore.isPending}>
                        {restore.isPending ? <ButtonSpinner /> : <RotateCcw />} Restore
                      </Button>
                    </div>
                  ) : null}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 md:px-8">
                  {preview.isPending ? (
                    <div className="space-y-3">{[90, 70, 80, 50].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}</div>
                  ) : preview.data ? (
                    <>
                      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{preview.data.title}</h1>
                      <DocView content={preview.data.content} />
                    </>
                  ) : null}
                </div>
              </>
            ) : (
              <Empty className="flex-1">
                <EmptyHeader>
                  <EmptyMedia variant="icon"><History /></EmptyMedia>
                  <EmptyTitle>No version selected</EmptyTitle>
                  <EmptyDescription>Pick a version on the left to preview it.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </div>
        <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Restore this version?</AlertDialogTitle>
              <AlertDialogDescription>
                The page will look like it did {confirm ? `on ${format(new Date(confirm.created_at), "PPp")}` : "then"}. Everyone editing sees the change at once. The current version stays in the history.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => confirm && restore.mutate(confirm.id)}>Restore</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
