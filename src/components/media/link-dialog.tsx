"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2, Search, Ticket } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { PendingDot } from "@/components/common/pending";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { get, qs } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { useLinkMedia } from "./hooks";

type Hit = { type: "work_item" | "doc" | "project"; id: string; key: string | null; title: string; space_id: string | null };

function useDebounced<T>(v: T, ms = 200) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

/** Reuse a file on another ticket or doc: search, pick, done. No copy is stored. */
export function LinkToDialog({ fileId, fileName, open, onOpenChange }: { fileId: string | null; fileName?: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 p-0 sm:max-w-lg">{open ? <LinkBody fileId={fileId} fileName={fileName} onOpenChange={onOpenChange} /> : null}</DialogContent>
    </Dialog>
  );
}

function LinkBody({ fileId, fileName, onOpenChange }: { fileId: string | null; fileName?: string; onOpenChange: (o: boolean) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim());
  const link = useLinkMedia();
  const res = useQuery({
    queryKey: ["media", "link-search", dq],
    enabled: dq.length > 0,
    queryFn: ({ signal }) => get<{ results: Hit[] }>(`/search${qs({ q: dq, limit: 15 })}`, signal).then((r) => r.results.filter((h) => h.type !== "project")),
    staleTime: 30_000,
  });
  const pick = (h: Hit) => {
    if (!fileId) return;
    link.mutate(
      { id: fileId, target: h.type === "work_item" ? { workItemId: h.id } : { docId: h.id } },
      {
        onSuccess: () => {
          toast.success(`Linked to ${h.key ?? h.title}`);
          onOpenChange(false);
        },
        onError: (e) => toast.error(errorText(e, "Couldn't link the file")),
      },
    );
  };

  return (
    <>
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>Use in another ticket or doc</DialogTitle>
          <DialogDescription className="truncate">{fileName ? `Link “${fileName}” without making a copy.` : "Link without making a copy."}</DialogDescription>
        </DialogHeader>
        <div className="relative px-4">
          <Search className="pointer-events-none absolute top-1/2 left-6.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets (ABC-12) or docs…" className="pl-8" />
        </div>
        <div className="max-h-80 min-h-28 overflow-y-auto border-t px-2 py-2">
          {!dq ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">Type a ticket key, title or doc name.</p>
          ) : res.isLoading ? (
            <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Searching…</p>
          ) : !res.data?.length ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing found.</p>
          ) : (
            <ul>
              {res.data.map((h) => (
                <li key={`${h.type}:${h.id}`}>
                  <button
                    type="button"
                    onClick={() => pick(h)}
                    disabled={link.isPending}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-60")}
                  >
                    {h.type === "work_item" ? <Ticket className="size-4 shrink-0 text-muted-foreground" /> : <FileText className="size-4 shrink-0 text-muted-foreground" />}
                    {h.key ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{h.key}</span> : null}
                    <span className="truncate">{h.title}</span>
                    <PendingDot show={link.isPending && (link.variables?.target as { workItemId?: string; docId?: string } | undefined)?.[h.type === "work_item" ? "workItemId" : "docId"] === h.id} className="ml-auto" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
    </>
  );
}
