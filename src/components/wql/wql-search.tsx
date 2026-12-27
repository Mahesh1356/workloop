"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Columns3, FileText, ListFilter, ClipboardList, RotateCw, Search, SearchX } from "lucide-react";
import { PageHeader, PageIcon } from "@/components/common/page";
import { ItemKey, PriorityChip } from "@/components/common/chips";
import { ProjectIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { NewBoardDialog } from "@/components/boards/new-board-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TableRowsSkeleton } from "@/components/app/skeletons";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePeople } from "@/lib/client/hooks";
import { ApiClientError, get } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import type { Enum } from "@/lib/client/types";
import { kindOf, quoteValue } from "@/lib/shared/wql/suggest";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { WqlInput, type WqlProblem } from "./wql-input";
import { WqlModeToggle, type FilterMode } from "./mode-toggle";
import { useValueSource, useWqlNames } from "./values";

type TicketRow = {
  id: string; key: string; number: number; title: string; project_id: string; project_key: string; status_id: string;
  status_category: Enum<"status_category">; priority: Enum<"priority">; priority_id: string | null; assignee_id: string | null; updated_at: string; due_date: string | null;
};
type DocRow = { id: string; title: string; icon: string | null; space_id: string; updated_at: string; updated_by: string | null; space: { name: string } | null };
type FormRow = { id: string; title: string; access: string; published_at: string | null; response_count: number; updated_at: string };
type Result =
  | { kind: "ticket"; items: TicketRow[]; total: number; statuses: { id: string; name: string; category: Enum<"status_category">; color: string | null }[]; projects: { id: string; key: string; name: string; icon: string | null; color: string | null }[] }
  | { kind: "doc"; items: DocRow[]; total: number }
  | { kind: "form"; items: FormRow[]; total: number };

const PAGE = 50;
const DEFAULT_QUERY = "assignee = me() AND statusCategory != Done ORDER BY updated DESC";
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * WL-31: Advanced search. One WQL query across every project you can see (or docs and forms
 * with kind = doc / kind = form). The query lives in the address (?wql=), so it can be shared.
 */
export function WqlSearch() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = sp.get("wql") ?? DEFAULT_QUERY;
  const mode: FilterMode = sp.get("mode") === "basic" ? "basic" : "wql";
  const [limit, setLimit] = useState(PAGE);
  const [prevQuery, setPrevQuery] = useState(query);
  if (prevQuery !== query) {
    setPrevQuery(query);
    setLimit(PAGE);
  }

  const setParams = (next: { wql?: string; mode?: FilterMode }) => {
    const p = new URLSearchParams(sp.toString());
    if (next.wql !== undefined) p.set("wql", next.wql);
    if (next.mode) {
      if (next.mode === "basic") p.set("mode", "basic");
      else p.delete("mode");
    }
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  const res = useQuery({
    queryKey: ["wql", "search", query, limit],
    queryFn: ({ signal }) => get<Result>(`/wql?q=${encodeURIComponent(query)}&limit=${limit}`, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });
  // A new query keeps the last results on screen while it runs (so "Show more" doesn't flash),
  // but a different query shows the loading shimmer instead of the old, unrelated rows.
  const [settledQuery, setSettledQuery] = useState(query);
  if (res.data && !res.isPlaceholderData && settledQuery !== query) setSettledQuery(query);
  const loading = res.isLoading || (res.isFetching && res.isPlaceholderData && settledQuery !== query);
  const problem: WqlProblem | null =
    res.error instanceof ApiClientError && res.error.status === 400
      ? { message: res.error.message, start: (res.error.details as { start?: number })?.start ?? 0, end: (res.error.details as { end?: number })?.end ?? 0 }
      : null;

  const names = useWqlNames();
  const { data: people } = usePeople();
  const values = useValueSource(names.data, people);
  const data = problem ? undefined : res.data;
  const shownKind = data?.kind ?? kindOf(query);
  useCrumbs([{ label: "Advanced search" }]);
  const [saveBoard, setSaveBoard] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Advanced search"
        description={
          shownKind === "doc" ? "Showing docs from every space you can open." : shownKind === "form" ? "Showing forms you can see." : "Showing tickets from every project you can see. Start with kind = doc or kind = form for docs or forms."
        }
        icon={<PageIcon icon={ListFilter} />}
        actions={
          shownKind === "ticket" && !problem ? (
            <Button variant="outline" size="sm" onClick={() => setSaveBoard(true)}><Columns3 /> Save as board</Button>
          ) : null
        }
      >
        <div className="flex flex-wrap items-start gap-2" data-testid="wql-bar">
          <WqlModeToggle mode={mode} onChange={(m) => setParams({ mode: m })} />
          {mode === "wql" ? (
            <WqlInput value={query} onRun={(q) => setParams({ wql: q })} values={values} customFields={names.data?.custom_fields} problem={problem} className="min-w-[16rem] basis-80" />
          ) : (
            <BasicSearch onRun={(words) => setParams({ wql: words ? `text ~ ${quoteValue(words)} ORDER BY updated DESC` : "ORDER BY updated DESC" })} />
          )}
          {mode === "wql" ? (
            <Button variant="ghost" size="sm" className="h-8" onClick={() => setParams({ mode: "basic" })}>Go back to search</Button>
          ) : null}
        </div>
      </PageHeader>

      <NewBoardDialog open={saveBoard} onOpenChange={setSaveBoard} wql={query.replace(/\s+ORDER\s+BY\s+[\s\S]*$/i, "")} />
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-6">
        {loading ? (
          <ResultsSkeleton kind={kindOf(query)} />
        ) : problem ? (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon"><SearchX /></EmptyMedia>
              <EmptyTitle>Fix the query to search</EmptyTitle>
              <EmptyDescription>{problem.message}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !data || data.items.length === 0 ? (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon"><SearchX /></EmptyMedia>
              <EmptyTitle>Nothing matches</EmptyTitle>
              <EmptyDescription>Try a different query. The help button (?) in the box has examples.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card" data-testid="wql-results">
            {data.kind === "ticket" ? <TicketTable r={data} people={people ?? []} /> : data.kind === "doc" ? <DocTable rows={data.items} /> : <FormTable rows={data.items} />}
            <div className="flex items-center justify-center gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
              <span data-testid="wql-count">{data.items.length} of {data.total} {data.kind === "doc" ? "docs" : data.kind === "form" ? "forms" : "tickets"}</span>
              {data.items.length < data.total ? (
                <Button variant="outline" size="sm" className="h-7" onClick={() => setLimit((l) => Math.min(500, l + PAGE))} disabled={res.isFetching || limit >= 500}>
                  Show more
                </Button>
              ) : null}
              <button type="button" aria-label="Refresh" title="Refresh" onClick={() => res.refetch()} className="rounded p-1 hover:bg-accent hover:text-foreground">
                <RotateCw className={cn("size-3.5", res.isFetching && "animate-spin")} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BasicSearch({ onRun }: { onRun: (words: string) => void }) {
  const [words, setWords] = useState("");
  return (
    <form className="relative min-w-[16rem] flex-1 basis-80" onSubmit={(e) => { e.preventDefault(); onRun(words.trim()); }}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Search titles, descriptions and comments" aria-label="Search tickets" className="h-8 pl-8" />
    </form>
  );
}

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
const TD = "px-3 py-2 align-middle";

type Col = { label: string; hide?: string };
const TICKET_COLS: Col[] = [{ label: "Ticket" }, { label: "Project", hide: "hidden md:table-cell" }, { label: "Status" }, { label: "Assignee", hide: "hidden sm:table-cell" }, { label: "Priority", hide: "hidden lg:table-cell" }, { label: "Updated", hide: "hidden lg:table-cell" }];
const DOC_COLS: Col[] = [{ label: "Doc" }, { label: "Space", hide: "hidden sm:table-cell" }, { label: "Updated", hide: "hidden md:table-cell" }];
const FORM_COLS: Col[] = [{ label: "Form" }, { label: "State" }, { label: "Responses", hide: "hidden sm:table-cell" }, { label: "Updated", hide: "hidden md:table-cell" }];

function Head({ cols }: { cols: Col[] }) {
  return (
    <thead className="border-b bg-muted/40">
      <tr>
        {cols.map((c) => (
          <th key={c.label} className={cn(TH, c.hide)}>{c.label}</th>
        ))}
      </tr>
    </thead>
  );
}

/** While a query runs: the results card with its real columns, each cell shimmering. */
function ResultsSkeleton({ kind }: { kind: "ticket" | "doc" | "form" }) {
  const cols = kind === "doc" ? DOC_COLS : kind === "form" ? FORM_COLS : TICKET_COLS;
  return (
    <div className="overflow-hidden rounded-xl border bg-card" role="status" aria-label="Loading results" aria-busy="true" data-testid="wql-loading">
      <table className="w-full text-sm">
        <Head cols={cols} />
        <tbody className="divide-y">
          <TableRowsSkeleton columns={cols.length} rows={8} hidden={cols.map((c) => c.hide ?? "")} firstClassName="w-full" cellClassName="px-3 py-2.5" />
        </tbody>
      </table>
      <div className="flex justify-center border-t px-4 py-2.5">
        <Skeleton className="h-3.5 w-24" />
      </div>
    </div>
  );
}

function TicketTable({ r, people }: { r: Extract<Result, { kind: "ticket" }>; people: { user_id: string; display_name: string; avatar_path: string | null }[] }) {
  const sheet = useItemSheet();
  const status = new Map(r.statuses.map((s) => [s.id, s]));
  const project = new Map(r.projects.map((p) => [p.id, p]));
  const person = new Map(people.map((p) => [p.user_id, p]));
  return (
    <table className="w-full text-sm">
      <Head cols={TICKET_COLS} />
      <tbody className="divide-y">
        {r.items.map((it) => {
          const st = status.get(it.status_id);
          const p = project.get(it.project_id);
          const a = it.assignee_id ? person.get(it.assignee_id) : null;
          const done = it.status_category === "done";
          return (
            <tr key={it.id} className="cursor-pointer hover:bg-accent/40" onClick={() => sheet.open(it.project_key, it.number)}>
              {/* max-w-0 + w-full: the title takes the free space and shortens with … instead of pushing columns out. */}
              <td className={cn(TD, "w-full max-w-0")}>
                <div className="flex min-w-0 items-center gap-2">
                  <ItemKey done={done} className="shrink-0">{it.key}</ItemKey>
                  <button type="button" className={cn("truncate text-left font-medium hover:underline", done && "text-muted-foreground")} onClick={(e) => { e.stopPropagation(); sheet.open(it.project_key, it.number); }}>
                    {it.title}
                  </button>
                </div>
              </td>
              <td className={cn(TD, "hidden md:table-cell")}>
                {p ? (
                  <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                    <ProjectIcon project={p} className="size-4" />
                    <span className="truncate">{p.name}</span>
                  </span>
                ) : null}
              </td>
              <td className={TD}>
                {st ? (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <StatusIcon category={st.category} color={st.color} />
                    {st.name}
                  </span>
                ) : null}
              </td>
              <td className={cn(TD, "hidden sm:table-cell")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <UserAvatar user={a ?? null} size="xs" />
                  <span className={cn("truncate", !a && "text-muted-foreground")}>{a?.display_name ?? "Unassigned"}</span>
                </span>
              </td>
              <td className={cn(TD, "hidden lg:table-cell")}><PriorityChip priority={it.priority} id={it.priority_id} /></td>
              <td className={cn(TD, "hidden whitespace-nowrap text-muted-foreground tabular-nums lg:table-cell")}>{when(it.updated_at)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DocTable({ rows }: { rows: DocRow[] }) {
  return (
    <table className="w-full text-sm">
      <Head cols={DOC_COLS} />
      <tbody className="divide-y">
        {rows.map((d) => (
          <tr key={d.id} className="hover:bg-accent/40">
            <td className={TD}>
              <Link href={`/docs/${d.space_id}/${d.id}`} className="flex min-w-0 items-center gap-2 font-medium hover:underline">
                <FileText className="size-4 shrink-0 text-[var(--tone-cyan)]" aria-hidden />
                <span className="truncate">{d.title || "Untitled page"}</span>
              </Link>
            </td>
            <td className={cn(TD, "hidden text-muted-foreground sm:table-cell")}>{d.space?.name}</td>
            <td className={cn(TD, "hidden whitespace-nowrap text-muted-foreground tabular-nums md:table-cell")}>{when(d.updated_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FormTable({ rows }: { rows: FormRow[] }) {
  return (
    <table className="w-full text-sm">
      <Head cols={FORM_COLS} />
      <tbody className="divide-y">
        {rows.map((f) => (
          <tr key={f.id} className="hover:bg-accent/40">
            <td className={TD}>
              <Link href={`/forms/${f.id}`} className="flex min-w-0 items-center gap-2 font-medium hover:underline">
                <ClipboardList className="size-4 shrink-0 text-[var(--tone-violet)]" aria-hidden />
                <span className="truncate">{f.title}</span>
              </Link>
            </td>
            <td className={TD}>
              <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", f.published_at ? "text-success" : "text-muted-foreground")}>
                <span className={cn("size-1.5 rounded-full", f.published_at ? "bg-success" : "bg-muted-foreground/50")} />
                {f.published_at ? "Live" : "Draft"}
              </span>
            </td>
            <td className={cn(TD, "hidden tabular-nums sm:table-cell")}>{f.response_count}</td>
            <td className={cn(TD, "hidden whitespace-nowrap text-muted-foreground tabular-nums md:table-cell")}>{when(f.updated_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
