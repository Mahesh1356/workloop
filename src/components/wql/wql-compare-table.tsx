"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, Columns3, GitCompareArrows, Minus } from "lucide-react";
import { Widget, WidgetError } from "@/components/dashboard/widgets";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ItemKey } from "@/components/common/chips";
import { PriorityIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePeople } from "@/lib/client/hooks";
import { ApiClientError, get } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { FIT_FETCH, FitRows } from "@/components/dashboard/fit-rows";
import { formatPlainDate, relativeTime } from "@/lib/shared/dates";
import type { Enum } from "@/lib/client/types";
import type { DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { DEFAULT_TABLE_COLUMNS, TABLE_COLUMNS, WQL_GROUPS, WQL_MEASURES, changePct, type TableColumn, type WqlGroup, type WqlMeasure } from "@/lib/shared/wql/group";
import { WqlInput } from "./wql-input";
import { useValueSource, useWqlNames } from "./values";
import { Pick, useWqlGroup } from "./wql-chart";

/* ------------------------------------------------------------------ Compare */

const NO_GROUP = "none" as const;
export function compareOf(w: DashboardWidget) {
  return {
    a: w.wql?.trim() || "resolved >= -7d",
    b: w.wql2?.trim() || "resolved >= -14d AND resolved < -7d",
    labelA: w.label?.trim() || "A",
    labelB: w.label2?.trim() || "B",
    by: (w.chart === "bar" ? (w.by ?? "assignee") : null) as WqlGroup | null,
    measure: (w.measure ?? "count") as WqlMeasure,
  };
}
const A_COLOR = "var(--chart-1)";
const B_COLOR = "color-mix(in oklab, var(--chart-1) 38%, var(--card))";

function Change({ a, b }: { a: number; b: number }) {
  const pct = changePct(a, b);
  const up = a > b;
  const same = a === b;
  const Icon = same ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <Badge variant={same ? "secondary" : up ? "info" : "warning"} className="tabular-nums">
      <Icon />
      {pct === null ? (same ? "same" : `${a - b > 0 ? "+" : ""}${Math.round((a - b) * 100) / 100}`) : `${pct > 0 ? "+" : ""}${pct}%`}
    </Badge>
  );
}

function Dot({ color }: { color: string }) {
  return <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />;
}

/** Two totals side by side, a bar that shows their share, and the change in words. */
function TotalsCompare({ a, b, labelA, labelB, qa, qb, unit }: { a: number; b: number; labelA: string; labelB: string; qa: string; qb: string; unit: string }) {
  const sum = a + b;
  const diff = a - b;
  return (
    <div className="flex flex-1 flex-col justify-center gap-5">
      <div className="grid grid-cols-2 divide-x">
        {[
          { name: labelA, v: a, q: qa, color: A_COLOR },
          { name: labelB, v: b, q: qb, color: B_COLOR },
        ].map((side, i) => (
          <Link key={i} href={`/search?wql=${encodeURIComponent(side.q)}`} className={cn("group/side rounded-md py-1", i === 0 ? "pr-4" : "pl-4")}>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Dot color={side.color} /> {side.name}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-5xl font-semibold tracking-tight tabular-nums group-hover/side:underline">{side.v}</span>
              <span className="text-xs text-muted-foreground">{unit}</span>
            </div>
          </Link>
        ))}
      </div>
      <div className="space-y-2">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          {sum ? (
            <>
              <span className="h-full" style={{ width: `${(a / sum) * 100}%`, background: A_COLOR }} />
              <span className="h-full" style={{ width: `${(b / sum) * 100}%`, background: B_COLOR }} />
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Change a={a} b={b} />
          <span>{diff === 0 ? `The same as ${labelB.toLowerCase()}` : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${labelB.toLowerCase()}`}</span>
        </div>
      </div>
    </div>
  );
}

/** Two queries side by side: two big numbers and the change, or person by person with two bars each. */
export function WqlCompareWidget({ w, label }: { w: DashboardWidget; label: string }) {
  const c = compareOf(w);
  const by = c.by ?? "status_category";
  const qa = useWqlGroup(c.a, by, c.measure);
  const qb = useWqlGroup(c.b, by, c.measure);
  const unit = WQL_MEASURES.find((m) => m.value === c.measure)?.label.toLowerCase();
  const loading = qa.isLoading || qb.isLoading;
  const error = qa.error ?? qb.error;
  const rows = useMemo(() => {
    if (!c.by || !qa.data || !qb.data) return [];
    const keys = new Map<string, { label: string; a: number; b: number }>();
    for (const r of qa.data.rows) keys.set(r.key, { label: r.label, a: r.value, b: 0 });
    for (const r of qb.data.rows) keys.set(r.key, { ...(keys.get(r.key) ?? { label: r.label, a: 0 }), b: r.value });
    return [...keys.entries()].map(([key, v]) => ({ key, ...v })).sort((x, y) => y.a + y.b - (x.a + x.b)).slice(0, w.size === "s" ? 5 : 10);
  }, [c.by, qa.data, qb.data, w.size]);
  const maxTotal = Math.max(1, ...rows.map((r) => r.a + r.b));
  return (
    <Widget title={label} description={<span>{c.labelA} <span className="text-muted-foreground/70">vs</span> {c.labelB}{c.by ? ` · by ${WQL_GROUPS.find((g) => g.value === c.by)?.label.toLowerCase()}` : ""}</span>} refreshing={(qa.isFetching || qb.isFetching) && !loading} fill>
      <div data-testid="wql-compare" className="flex min-h-0 flex-1 flex-col">
        {loading ? (
          <Skeleton className="h-28 w-full" />
        ) : error ? (
          error instanceof ApiClientError && error.status === 400 ? <p className="text-sm text-destructive">{error.message} Choose Customise, then the compare button, to fix it.</p> : <WidgetError error={error} />
        ) : qa.data && qb.data ? (
          !c.by ? (
            <TotalsCompare a={qa.data.total} b={qb.data.total} labelA={c.labelA} labelB={c.labelB} qa={c.a} qb={c.b} unit={unit ?? ""} />
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No tickets match.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><Dot color={A_COLOR} /> {c.labelA} <span className="font-medium text-foreground tabular-nums">{qa.data.total}</span></span>
                <span className="flex items-center gap-1.5"><Dot color={B_COLOR} /> {c.labelB} <span className="font-medium text-foreground tabular-nums">{qb.data.total}</span></span>
                <span className="ml-auto"><Change a={qa.data.total} b={qb.data.total} /></span>
              </div>
              {/* One bar per row, split into the two sides, so each person reads as one total. */}
              <ul className="space-y-2.5">
                {rows.map((r) => {
                  const total = r.a + r.b;
                  return (
                    <li key={r.key} className="group/row">
                      <div className="mb-1 flex items-baseline gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{r.label}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          <span className="font-medium text-foreground">{total}</span> · {r.a} {c.labelA.toLowerCase()}, {r.b} {c.labelB.toLowerCase()}
                        </span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${r.a} ${c.labelA}, ${r.b} ${c.labelB}`}>
                        <span className="h-full transition-[width] duration-300" style={{ width: `${(r.a / maxTotal) * 100}%`, background: A_COLOR }} />
                        <span className="h-full transition-[width] duration-300" style={{ width: `${(r.b / maxTotal) * 100}%`, background: B_COLOR }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )
        ) : null}
      </div>
    </Widget>
  );
}

/** Customise a Compare: both queries, their names, and an optional grouping. */
export function WqlCompareMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
  const names = useWqlNames();
  const { data: people } = usePeople();
  const values = useValueSource(names.data, people);
  const c = compareOf(w);
  const groupOptions = [{ value: NO_GROUP, label: "Totals only" }, ...WQL_GROUPS.filter((g) => !["due_week", "created_week", "done_week"].includes(g.value))];
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Edit the comparison"><GitCompareArrows /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Edit the comparison</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(36rem,90vw)] space-y-3">
        {(["a", "b"] as const).map((side) => (
          <div key={side} className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Dot color={side === "a" ? A_COLOR : B_COLOR} />
              <Input
                defaultValue={side === "a" ? c.labelA : c.labelB}
                onBlur={(e) => onChange({ ...w, [side === "a" ? "label" : "label2"]: e.target.value.trim().slice(0, 40) || undefined })}
                className="h-7 w-44 text-xs"
                aria-label={side === "a" ? "Name of the first side" : "Name of the second side"}
              />
            </div>
            <WqlInput value={side === "a" ? c.a : c.b} onRun={(q) => onChange({ ...w, [side === "a" ? "wql" : "wql2"]: q })} values={values} customFields={names.data?.custom_fields} />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">Press Enter in a query to save it.</p>
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Compare" value={(c.by ?? NO_GROUP) as string} options={groupOptions as { value: string; label: string }[]} onChange={(v) => onChange(v === NO_GROUP ? { ...w, chart: "number", by: undefined } : { ...w, chart: "bar", by: v as WqlGroup })} />
          <Pick label="Count" value={c.measure} options={WQL_MEASURES} onChange={(measure) => onChange({ ...w, measure })} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ Table */

type Row = {
  id: string; key: string; number: number; title: string; project_key: string; status_id: string; status_category: Enum<"status_category">;
  assignee_id: string | null; priority: Enum<"priority">; priority_id: string | null; due_date: string | null; story_points: number | null; updated_at: string; created_at: string;
};
type Answer = { kind: "ticket"; items: Row[]; total: number; statuses: { id: string; name: string; category: Enum<"status_category">; color: string | null }[] } | { kind: "doc" | "form"; items: unknown[]; total: number };
const PRIORITY_RANK: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 };

/** A ticket table from a WQL query, with the person's chosen columns, sortable by clicking a header. */
export function WqlTableWidget({ w, label }: { w: DashboardWidget; label: string }) {
  const q = w.wql?.trim() || "statusCategory != Done ORDER BY updated DESC";
  const cols: TableColumn[] = w.columns?.length ? w.columns : DEFAULT_TABLE_COLUMNS;
  const base = w.size === "m" ? 10 : 25;
  const limit = FIT_FETCH;
  const res = useQuery({ queryKey: ["wql", "table", q, limit], queryFn: ({ signal }) => get<Answer>(`/wql?q=${encodeURIComponent(q)}&limit=${limit}`, signal), retry: false, refetchInterval: 60_000 });
  const sheet = useItemSheet();
  const { data: people } = usePeople();
  const person = new Map((people ?? []).map((p) => [p.user_id, p]));
  const [sort, setSort] = useState<{ col: TableColumn; asc: boolean } | null>(null);
  const d = res.data;
  const status = new Map(d?.kind === "ticket" ? d.statuses.map((s) => [s.id, s]) : []);
  const valueOf = (r: Row, c: TableColumn): string | number => {
    switch (c) {
      case "key": return r.number;
      case "title": return r.title.toLowerCase();
      case "status": return status.get(r.status_id)?.name ?? "";
      case "assignee": return r.assignee_id ? (person.get(r.assignee_id)?.display_name ?? "") : "~";
      case "priority": return PRIORITY_RANK[r.priority] ?? 0;
      case "due": return r.due_date ?? "9999";
      case "points": return r.story_points ?? -1;
      case "updated": return r.updated_at;
      case "created": return r.created_at;
    }
  };
  const items = d?.kind === "ticket" ? [...d.items] : [];
  if (sort) items.sort((x, y) => { const a = valueOf(x, sort.col); const b = valueOf(y, sort.col); return (a < b ? -1 : a > b ? 1 : 0) * (sort.asc ? 1 : -1); });
  const open = `/search?wql=${encodeURIComponent(q)}`;
  return (
    <Widget title={label} description={<span className="block truncate" title={q}>{d?.kind === "ticket" ? `${d.total === 1 ? "1 ticket" : `${d.total} tickets`}` : "Tickets"}</span>} refreshing={res.isFetching && !res.isLoading} actions={<Button asChild variant="ghost" size="sm" className="h-7 text-xs"><Link href={open}>Open all</Link></Button>} fill>
      <div data-testid="wql-table" className="-mx-1 flex min-h-0 flex-1 flex-col">
        {res.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : res.error ? (
          res.error instanceof ApiClientError && res.error.status === 400 ? <p className="text-sm text-destructive">{res.error.message}</p> : <WidgetError error={res.error} />
        ) : !d || d.kind !== "ticket" ? (
          <p className="text-sm text-muted-foreground">This table shows tickets.</p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No tickets match.</p>
        ) : (
          <FitRows
            items={items}
            base={base}
            after={(n) => (d.total > n ? <p className="mt-2 px-1 text-xs text-muted-foreground tabular-nums">{n} of {d.total} · <Link href={open} className="text-primary hover:underline">see all</Link></p> : null)}
          >
            {(shown) => (
          <Table>
            <TableHeader>
              <TableRow>
                {cols.map((c) => (
                  <TableHead key={c} className={cn("h-8 text-xs", (c === "points") && "text-right")}>
                    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => (s?.col === c ? { col: c, asc: !s.asc } : { col: c, asc: true }))}>
                      {TABLE_COLUMNS.find((x) => x.value === c)?.label}
                      {sort?.col === c ? (sort.asc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const st = status.get(r.status_id);
                const a = r.assignee_id ? person.get(r.assignee_id) : null;
                return (
                  <TableRow key={r.id} data-fit-row className="cursor-pointer" onClick={() => sheet.open(r.project_key, r.number)}>
                    {cols.map((c) => (
                      <TableCell key={c} className={cn("py-1.5 text-ui", c === "title" && "max-w-[22rem] truncate", c === "points" && "text-right tabular-nums")}>
                        {c === "key" ? <ItemKey done={r.status_category === "done"}>{r.key}</ItemKey>
                          : c === "title" ? r.title
                          : c === "status" ? (st ? <span className="inline-flex items-center gap-1.5"><StatusIcon category={st.category} color={st.color} />{st.name}</span> : null)
                          : c === "assignee" ? (a ? <span className="inline-flex items-center gap-1.5"><UserAvatar user={a} size="xs" />{a.display_name}</span> : <span className="text-muted-foreground">Unassigned</span>)
                          : c === "priority" ? <PriorityIcon priority={r.priority} id={r.priority_id} />
                          : c === "due" ? (r.due_date ? <span className={cn(r.status_category !== "done" && r.due_date < new Date().toISOString().slice(0, 10) && "text-destructive")}>{formatPlainDate(r.due_date)}</span> : <span className="text-muted-foreground">—</span>)
                          : c === "points" ? (r.story_points ?? "")
                          : c === "updated" ? relativeTime(r.updated_at)
                          : relativeTime(r.created_at)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
            )}
          </FitRows>
        )}
      </div>
    </Widget>
  );
}

/** Customise a Table: the query and the columns. */
export function WqlTableMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
  const names = useWqlNames();
  const { data: people } = usePeople();
  const values = useValueSource(names.data, people);
  const cols: TableColumn[] = w.columns?.length ? w.columns : DEFAULT_TABLE_COLUMNS;
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Edit the table"><Columns3 /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Edit the table</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(36rem,90vw)] space-y-3">
        <div>
          <p className="mb-2 text-sm font-medium">WQL query</p>
          <WqlInput value={w.wql?.trim() || "statusCategory != Done ORDER BY updated DESC"} onRun={(wql) => onChange({ ...w, wql })} values={values} customFields={names.data?.custom_fields} />
          <p className="mt-1.5 text-xs text-muted-foreground">Press Enter to save the query. ORDER BY sets the starting order.</p>
        </div>
        <div>
          <Label className="text-xs">Columns</Label>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {TABLE_COLUMNS.map((c) => {
              const on = cols.includes(c.value);
              return (
                <label key={c.value} className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={on}
                    disabled={on && cols.length === 1}
                    onCheckedChange={(v) => onChange({ ...w, columns: v ? TABLE_COLUMNS.map((x) => x.value).filter((x) => x === c.value || cols.includes(x)) : cols.filter((x) => x !== c.value) })}
                  />
                  {c.label}
                </label>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
