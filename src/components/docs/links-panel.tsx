"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { ButtonSpinner } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { Link2, Plus, Ticket, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { del, get, post } from "@/lib/client/api";
import { useItemSheet } from "@/components/items/item-sheet";
import { cn } from "@/lib/utils";
import { docKeys } from "./hooks";
import type { DocDetail, DocLink } from "./types";

type Hit = { type: string; id: string; key: string | null; title: string };

function StatusDot({ link }: { link: DocLink }) {
  return (
    <span
      className={cn("size-2 shrink-0 rounded-full", !link.status?.color && "bg-muted-foreground/40")}
      style={link.status?.color ? { background: link.status.color } : undefined}
      title={link.status?.name ?? undefined}
    />
  );
}

/** Linked tickets: list, open in the ticket sheet, link by search or key, unlink. */
export function LinksPanel({ detail, canEdit }: { detail: DocDetail; canEdit: boolean }) {
  const qc = useQueryClient();
  const sheet = useItemSheet();
  const docId = detail.doc.id;
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const links = detail.links;
  const refresh = () => qc.invalidateQueries({ queryKey: docKeys.doc(docId) });

  const search = useQuery({
    queryKey: ["search", "tickets", q],
    queryFn: ({ signal }) => get<{ results: Hit[] }>(`/search?q=${encodeURIComponent(q)}&limit=8`, signal).then((r) => r.results.filter((h) => h.type === "work_item" && h.key)),
    enabled: adding && q.trim().length > 0,
    staleTime: 10_000,
  });

  const link = useMutation({
    mutationFn: (v: { work_item_id?: string; key?: string }) => post(`/docs/${docId}/links`, v),
    onSuccess: () => {
      setQ("");
      setAdding(false);
      void refresh();
      toast.success("Ticket linked");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't link the ticket")),
  });
  const unlink = useMutation({
    mutationFn: (id: string) => del(`/docs/${docId}/links?work_item_id=${id}`),
    onSuccess: async () => {
      toast.success("Ticket unlinked");
      await refresh();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't unlink the ticket")),
  });
  const linking = (v: { work_item_id?: string; key?: string }) =>
    link.isPending && ((v.work_item_id && link.variables?.work_item_id === v.work_item_id) || (v.key && link.variables?.key === v.key));

  const keyLike = /^[A-Za-z][A-Za-z0-9]{1,5}-\d{1,9}$/.test(q.trim());
  const linked = new Set(links.map((l) => l.work_item_id));

  return (
    <Popover onOpenChange={(v) => !v && setAdding(false)}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5" aria-label={`Linked tickets (${links.length})`}>
          <Ticket className="size-4" />
          <span className="hidden sm:inline">Tickets</span>
          {links.length ? <span className="rounded bg-muted px-1 text-[11px] font-medium tabular-nums">{links.length}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <div className="text-sm font-medium">Linked tickets</div>
          {canEdit && !adding ? (
            <Button variant="ghost" size="sm" className="h-7" onClick={() => setAdding(true)}><Plus /> Link</Button>
          ) : null}
        </div>
        {adding ? (
          <Command shouldFilter={false} className="border-b">
            <CommandInput autoFocus placeholder="Search tickets or type a key like WL-12" value={q} onValueChange={setQ} />
            <CommandList className="max-h-56">
              {q.trim() ? <CommandEmpty>{search.isFetching ? "Searching…" : "No tickets found."}</CommandEmpty> : null}
              <CommandGroup>
                {keyLike && !(search.data ?? []).some((h) => h.key?.toUpperCase() === q.trim().toUpperCase()) ? (
                  <CommandItem value={`key-${q}`} disabled={link.isPending} onSelect={() => link.mutate({ key: q.trim() })}>
                    <Link2 /> Link {q.trim().toUpperCase()}
                    <PendingDot show={!!linking({ key: q.trim() })} className="ml-auto" />
                  </CommandItem>
                ) : null}
                {(search.data ?? []).map((h) => (
                  <CommandItem key={h.id} value={h.id} disabled={linked.has(h.id) || link.isPending} onSelect={() => link.mutate({ work_item_id: h.id })}>
                    <span className="font-mono text-xs text-muted-foreground">{h.key}</span>
                    <span className="min-w-0 flex-1 truncate">{h.title}</span>
                    <PendingDot show={!!linking({ work_item_id: h.id })} />
                    {linked.has(h.id) ? <span className="text-xs text-muted-foreground">Linked</span> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        ) : null}
        <div className="max-h-72 overflow-y-auto p-1">
          {links.length === 0 ? (
            <p className="px-3 py-5 text-center text-sm text-muted-foreground">
              No tickets linked yet.{canEdit ? " Link the tickets this page specs or documents." : ""}
            </p>
          ) : (
            links.map((l) => (
              <div
                key={l.work_item_id}
                {...pendingProps(unlink.isPending && unlink.variables === l.work_item_id)}
                className={cn("group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/60", pendingClass(unlink.isPending && unlink.variables === l.work_item_id))}
              >
                <StatusDot link={l} />
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => sheet.open(l.project_key, l.number)}>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{l.key}</span>
                  <span className={cn("truncate text-sm", l.status?.category === "done" && "text-muted-foreground line-through")}>{l.title}</span>
                </button>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => unlink.mutate(l.work_item_id)}
                    disabled={unlink.isPending && unlink.variables === l.work_item_id}
                    className="inline-flex size-6 items-center justify-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 group-data-[pending]:opacity-100 hover:bg-background hover:text-foreground max-md:opacity-100"
                    aria-label={`Unlink ${l.key}`}
                  >
                    {unlink.isPending && unlink.variables === l.work_item_id ? <ButtonSpinner className="size-3.5" /> : <X className="size-3.5" />}
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
