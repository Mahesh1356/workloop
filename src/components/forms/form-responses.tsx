"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/client/api";
import Link from "@/components/app/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { BarChart3, ChevronLeft, ChevronRight, Download, Globe, Inbox, Paperclip, Star, Table2, Ticket, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PendingButton } from "@/components/common/pending-button";
import { ItemKey } from "@/components/common/chips";
import { ProjectIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorText } from "@/lib/client/action-toast";
import { usePeople, useProjects } from "@/lib/client/hooks";
import { formatMoment } from "@/lib/shared/dates";
import { BrandIcon } from "@/components/integrations/brand-icons";
import { SOURCE_LABEL, answerText, type FileAnswer, type FormField } from "@/lib/shared/forms";
import { cn } from "@/lib/utils";
import { PAGE_SIZE, useDeleteResponse, useFormSummary, useResponses, useResponseTicket } from "./hooks";
import { FormIcon } from "./form-icon";
import type { FieldSummary, Form, FormResponse } from "./types";

/** Responses tab: a summary like Google Forms, or a table of every response with its ticket. */
export function FormResponses({ form }: { form: Form }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const [view, setView] = useState<"summary" | "table">(sp.get("view") === "summary" ? "summary" : "table");
  const [page, setPage] = useState(0);
  const [tickets, setTickets] = useState<"all" | "with" | "without">("all");
  const openId = sp.get("response");
  const { data: people } = usePeople();
  const open = (rid: string | null) => window.history.replaceState(null, "", `${pathname}?tab=responses${rid ? `&response=${rid}` : ""}`);

  if (form.response_count === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Inbox /></EmptyMedia>
            <EmptyTitle>No responses yet</EmptyTitle>
            <EmptyDescription>Share the form&apos;s link from the Sharing tab. Responses show here as they arrive.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4" data-testid="form-responses">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as typeof view)} variant="outline" size="sm">
          <ToggleGroupItem value="table" aria-label="Table"><Table2 /> Table</ToggleGroupItem>
          <ToggleGroupItem value="summary" aria-label="Summary"><BarChart3 /> Summary</ToggleGroupItem>
        </ToggleGroup>
        {view === "table" ? (
          <Select value={tickets} onValueChange={(v) => { setTickets(v as typeof tickets); setPage(0); }}>
            <SelectTrigger size="sm" className="w-44" aria-label="Show"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All responses</SelectItem>
              <SelectItem value="without">Without a ticket</SelectItem>
              <SelectItem value="with">With a ticket</SelectItem>
            </SelectContent>
          </Select>
        ) : null}
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => exportCsv(form, people ?? [])}><Download /> Export CSV</Button>
      </div>
      {view === "summary" ? <Summary form={form} /> : <ResponsesTable form={form} page={page} setPage={setPage} tickets={tickets} onOpen={open} />}
      <ResponseSheet form={form} id={openId} onClose={() => open(null)} onOpen={(rid) => open(rid)} />
    </div>
  );
}

/* ------------------------------------------------------------------ table */

function Sender({ r, compact }: { r: Pick<FormResponse, "submitted_by" | "source" | "source_meta">; compact?: boolean }) {
  const { data: people } = usePeople();
  const p = r.submitted_by ? people?.find((x) => x.user_id === r.submitted_by) : null;
  if (!r.submitted_by && (r.source === "slack" || r.source === "teams")) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground" title={`No Workloop account. Sent from ${SOURCE_LABEL[r.source]}.`}>
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted"><BrandIcon brand={r.source} className="size-3" /></span>
        <span className="truncate">{r.source_meta?.name || (r.source === "slack" ? "Slack user" : "Teams user")}</span>
      </span>
    );
  }
  if (!r.submitted_by) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
        <span className="flex size-5 items-center justify-center rounded-full bg-muted"><Globe className="size-3" /></span>
        {compact ? "Public" : "Public visitor"}
      </span>
    );
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <UserAvatar user={p ?? null} size="xs" />
      <span className="truncate">{p?.display_name ?? "Former member"}</span>
      {r.source === "slack" || r.source === "teams" ? (
        <span title={`Sent from ${SOURCE_LABEL[r.source]}`} className="inline-flex shrink-0">
          <BrandIcon brand={r.source} className="size-3.5" />
          <span className="sr-only">from {SOURCE_LABEL[r.source]}</span>
        </span>
      ) : null}
    </span>
  );
}

function TicketCell({ form, r }: { form: Form; r: FormResponse }) {
  const [ask, setAsk] = useState(false);
  if (r.ticket && !r.ticket.deleted_at && r.ticket.project) {
    return (
      <Link href={`/p/${r.ticket.project.key}/items/${r.ticket.number}`} className="inline-flex items-center gap-1 rounded px-1 hover:bg-accent" onClick={(e) => e.stopPropagation()}>
        <Ticket className="size-3.5 text-muted-foreground" />
        <ItemKey className="text-foreground">{`${r.ticket.project.key}-${r.ticket.number}`}</ItemKey>
      </Link>
    );
  }
  if (r.work_item_id && !r.ticket) return <span className="text-xs text-muted-foreground">Ticket in another project</span>;
  return (
    <>
      <Button size="xs" variant="outline" onClick={(e) => { e.stopPropagation(); setAsk(true); }} data-testid="create-ticket">
        <Ticket /> Create ticket
      </Button>
      {ask ? <CreateTicketDialog form={form} response={r} onClose={() => setAsk(false)} /> : null}
    </>
  );
}

function ResponsesTable({ form, page, setPage, tickets, onOpen }: { form: Form; page: number; setPage: (n: number) => void; tickets: "all" | "with" | "without"; onOpen: (id: string) => void }) {
  const q = useResponses(form.id, page, tickets);
  const data = q.data;
  // A new page or filter shows shimmer rows until its responses arrive (not the old page's rows).
  const isPending = q.isPending || q.isPlaceholderData;
  const isFetching = q.isFetching;
  const cols = form.fields.filter((f) => f.type !== "file").slice(0, 3);
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="rounded-xl border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-14 px-3 py-2.5 font-medium">#</th>
              <th className="w-36 px-3 py-2.5 font-medium">Sent</th>
              <th className="w-40 px-3 py-2.5 font-medium">From</th>
              {cols.map((f) => <th key={f.id} className="max-w-56 truncate px-3 py-2.5 font-medium">{f.label}</th>)}
              <th className="w-40 px-3 py-2.5 font-medium">Ticket</th>
            </tr>
          </thead>
          <tbody className={cn(isFetching && !isPending && "opacity-70")}>
            {isPending
              ? [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b last:border-0" aria-busy="true">
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-6" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-28" /></td>
                    {cols.map((f) => <td key={f.id} className="px-3 py-2.5"><Skeleton className="h-4" style={{ width: `${50 + ((i * 17) % 40)}%` }} /></td>)}
                    <td className="px-3 py-2.5"><Skeleton className="h-4 w-20" /></td>
                  </tr>
                ))
              : (data?.responses ?? []).map((r) => (
                  <tr key={r.id} onClick={() => onOpen(r.id)} className="cursor-pointer border-b transition-colors last:border-0 hover:bg-accent/40" data-testid="response-row">
                    <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{r.number}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground" title={formatMoment(r.created_at)}>{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</td>
                    <td className="max-w-40 px-3 py-2.5"><Sender r={r} /></td>
                    {cols.map((f) => (
                      <td key={f.id} className="max-w-56 truncate px-3 py-2.5">{answerText(f, r.answers[f.id]) || <span className="text-muted-foreground/60">—</span>}</td>
                    ))}
                    <td className="px-3 py-2.5"><TicketCell form={form} r={r} /></td>
                  </tr>
                ))}
            {!isPending && !data?.responses.length ? (
              <tr><td colSpan={cols.length + 4} className="px-3 py-8 text-center text-sm text-muted-foreground">No responses match.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>{page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}</span>
          <Button size="icon-xs" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Newer"><ChevronLeft /></Button>
          <Button size="icon-xs" variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Older"><ChevronRight /></Button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ one response */

function ResponseSheet({ form, id, onClose, onOpen }: { form: Form; id: string | null; onClose: () => void; onOpen: (id: string) => void }) {
  const { data } = useResponses(form.id, 0, "all");
  const list = data?.responses ?? [];
  const cached = list.find((r) => r.id === id);
  // Not on the first page (or opened from a ticket's link): fetch it on its own.
  const one = useQuery({
    queryKey: ["forms", form.id, "response", id],
    queryFn: ({ signal }) => get<{ response: FormResponse }>(`/forms/${form.id}/responses/${id}`, signal).then((x) => x.response),
    enabled: !!id && !cached,
  });
  const remove = useDeleteResponse(form.id);
  const r = cached ?? one.data ?? null;
  // Newer and older responses on the loaded page, for the arrows.
  const at = cached ? list.indexOf(cached) : -1;
  const newer = at > 0 ? list[at - 1] : null;
  const older = at >= 0 && at < list.length - 1 ? list[at + 1] : null;
  const answered = r ? form.fields.filter((f) => { const v = r.answers[f.id]; return !(v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)); }).length : 0;
  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl" data-testid="response-sheet">
        <SheetHeader className="flex-row items-start gap-3 border-b p-5 pr-12">
          <FormIcon id={form.id} size="lg" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base">{r ? `Response #${r.number}` : "Response"}</SheetTitle>
            <SheetDescription className="truncate">{form.title}</SheetDescription>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" disabled={!newer} onClick={() => newer && onOpen(newer.id)} aria-label="Newer response"><ChevronLeft /></Button>
            <Button variant="ghost" size="icon-sm" disabled={!older} onClick={() => older && onOpen(older.id)} aria-label="Older response"><ChevronRight /></Button>
          </div>
        </SheetHeader>
        {r ? (
          <div className="space-y-5 p-5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border bg-muted/30 p-4 text-ui">
              <div className="min-w-0">
                <dt className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">Sent by</dt>
                <dd className="mt-1 min-w-0"><Sender r={r} /></dd>
              </div>
              <div className="min-w-0">
                <dt className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">When</dt>
                <dd className="mt-1" title={formatMoment(r.created_at)}>{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">From</dt>
                <dd className="mt-1 truncate">{[SOURCE_LABEL[r.source] ?? "Web form", r.source !== "web" ? r.source_meta?.channel : null].filter(Boolean).join(" · ")}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">Ticket</dt>
                <dd className="mt-1"><TicketCell form={form} r={r} /></dd>
              </div>
            </dl>

            <section aria-label="Answers">
              <h3 className="mb-2 flex items-baseline justify-between text-ui font-semibold">
                Answers
                <span className="text-xs font-normal text-muted-foreground">{answered} of {form.fields.length} answered</span>
              </h3>
              <ol className="divide-y rounded-xl border bg-card">
                {form.fields.map((f, i) => (
                  <li key={f.id} className="flex gap-3 p-4">
                    <span className="inline-flex shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-semibold text-foreground tabular-nums size-7" aria-hidden>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground"><span className="sr-only">Question {i + 1}: </span>{f.label || "Untitled question"}</p>
                      <div className="mt-1 text-sm break-words whitespace-pre-wrap text-foreground">
                        <AnswerView form={form} field={f} r={r} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <div className="flex justify-end border-t pt-4">
              <PendingButton
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                pending={remove.isPending}
                onClick={() =>
                  remove.mutate(r.id, {
                    onSuccess: () => { toast.success(`Response #${r.number} deleted`); onClose(); },
                    onError: (e) => toast.error(errorText(e, "Couldn't delete the response")),
                  })
                }
              >
                <Trash2 /> Delete response
              </PendingButton>
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-5"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function AnswerView({ form, field: f, r }: { form: Form; field: FormField; r: FormResponse }) {
  const v = r.answers[f.id];
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return <span className="text-muted-foreground/60">No answer</span>;
  if (f.type === "file") {
    return (
      <span className="flex flex-col gap-1">
        {(v as FileAnswer[]).map((file, i) => (
          <a key={i} href={`/api/v1/forms/${form.id}/responses/${r.id}/files?field=${f.id}&i=${i}`} className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
            <Paperclip className="size-3.5 text-muted-foreground" /> {file.name}
          </a>
        ))}
      </span>
    );
  }
  if (f.type === "rating" && typeof v === "number") {
    return (
      <span className="inline-flex items-center gap-0.5" aria-label={`${v} of ${f.max}`}>
        {Array.from({ length: f.max }, (_, i) => <Star key={i} className={cn("size-4", i < v ? "fill-(--tone-yellow) text-(--tone-yellow)" : "text-muted-foreground/30")} />)}
      </span>
    );
  }
  return <>{answerText(f, v)}</>;
}

/* ------------------------------------------------------------------ create ticket by hand */

function CreateTicketDialog({ form, response, onClose }: { form: Form; response: FormResponse; onClose: () => void }) {
  const { data: projects = [] } = useProjects();
  const usable = projects.filter((p) => !p.archived_at && (p.my_role === "admin" || p.my_role === "member"));
  const [projectId, setProjectId] = useState<string | undefined>(form.ticket_project_id ?? undefined);
  const create = useResponseTicket(form.id);
  const router = useRouter();
  const go = () =>
    create.mutate(
      { rid: response.id, project_id: projectId },
      {
        onSuccess: (item) => {
          toast.success(`Ticket ${item.key} created`, { description: `From response #${response.number}`, action: { label: "Open", onClick: () => router.push(`/p/${item.project_key}/items/${item.number}`) } });
          onClose();
        },
        onError: (e) => toast.error(errorText(e, "Couldn't create the ticket")),
      },
    );
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Create a ticket from response #{response.number}</DialogTitle>
          <DialogDescription>The ticket gets the answers in its description, a Form badge and a link back to this response.</DialogDescription>
        </DialogHeader>
        <Select value={projectId} onValueChange={setProjectId}>
          <SelectTrigger className="w-full" aria-label="Project"><SelectValue placeholder="Pick a project" /></SelectTrigger>
          <SelectContent>
            {usable.map((p) => <SelectItem key={p.id} value={p.id}><ProjectIcon project={p} className="size-4 text-[8px]" /> {p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton disabled={!projectId} pending={create.isPending} onClick={go} data-testid="confirm-create-ticket"><Ticket /> Create ticket</PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ summary */

function Summary({ form }: { form: Form }) {
  const { data, isPending } = useFormSummary(form.id);
  if (isPending || !data) return <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>;
  return (
    <div className="space-y-3" data-testid="form-summary">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Responses" value={data.total} />
        <Stat label="Became tickets" value={data.tickets} />
        <Stat label="Questions" value={data.fields.length} className="hidden sm:block" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {data.fields.map((f, i) => <FieldCard key={f.id} f={f} n={i + 1} total={data.total} />)}
      </div>
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className={cn("rounded-xl border bg-card p-4", className)}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function FieldCard({ f, n, total }: { f: FieldSummary; n: number; total: number }) {
  const max = Math.max(1, ...(f.counts ?? []).map((c) => c.count));
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-start gap-2">
        <span className="inline-flex shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-semibold text-foreground tabular-nums size-7" aria-hidden>{n}</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{f.label}</div>
          <div className="text-xs text-muted-foreground">{f.answered} of {total} answered{f.type === "rating" && f.average != null ? ` · average ${f.average}` : ""}</div>
        </div>
      </div>
      {f.counts ? (
        <div className="mt-3 space-y-1.5">
          {f.counts.map((c) => (
            <div key={c.value} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2rem] items-center gap-2 text-xs">
              <span className="truncate" title={c.value}>{f.type === "rating" ? `${c.value} ★` : c.value}</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${(c.count / max) * 100}%` }} />
              </span>
              <span className="text-right text-muted-foreground tabular-nums">{c.count}</span>
            </div>
          ))}
        </div>
      ) : null}
      {f.recent ? (
        f.recent.length ? (
          <ul className="mt-3 space-y-1.5">
            {f.recent.map((t, i) => <li key={i} className="truncate rounded-md bg-muted/40 px-2 py-1.5 text-xs" title={t}>{t}</li>)}
          </ul>
        ) : <p className="mt-3 text-xs text-muted-foreground">No answers yet.</p>
      ) : null}
      {f.type === "file" ? <p className="mt-3 text-xs text-muted-foreground">Open a response to download its files.</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ export */

async function exportCsv(form: Form, people: { user_id: string; display_name: string }[]) {
  const t = toast.loading("Preparing the CSV…");
  try {
    const rows: FormResponse[] = [];
    for (let offset = 0; offset < 10_000; offset += 200) {
      const r = await fetch(`/api/v1/forms/${form.id}/responses?limit=200&offset=${offset}`, { credentials: "same-origin" });
      if (!r.ok) throw new Error("export failed");
      const j = (await r.json()) as { responses: FormResponse[]; total: number };
      rows.push(...j.responses);
      if (rows.length >= j.total || !j.responses.length) break;
    }
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    // Cells that start like a formula are prefixed so spreadsheets don't run them.
    const cell = (s: string) => esc(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
    const head = ["Number", "Sent", "From", "Source", ...form.fields.map((f) => f.label), "Ticket"];
    const lines = [head.map(cell).join(",")];
    for (const r of rows.reverse()) {
      lines.push(
        [
          String(r.number),
          r.created_at,
          r.submitted_by ? (people.find((p) => p.user_id === r.submitted_by)?.display_name ?? "Former member") : r.source !== "web" && r.source_meta?.name ? r.source_meta.name : "Public visitor",
          SOURCE_LABEL[r.source] ?? r.source,
          ...form.fields.map((f) => answerText(f, r.answers[f.id])),
          r.ticket?.project ? `${r.ticket.project.key}-${r.ticket.number}` : "",
        ].map(cell).join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${form.title.replace(/[^\w -]+/g, "").trim() || "form"} responses.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Exported ${rows.length} responses`, { id: t });
  } catch {
    toast.error("Couldn't export the responses", { id: t });
  }
}
