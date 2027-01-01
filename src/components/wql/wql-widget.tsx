"use client";

import Link from "next/link";
import { FIT_FETCH, FitRows } from "@/components/dashboard/fit-rows";
import { useQuery } from "@tanstack/react-query";
import { SquareCode } from "lucide-react";
import { Widget, WidgetError } from "@/components/dashboard/widgets";
import { ItemKey } from "@/components/common/chips";
import { StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TicketRowsSkeleton } from "@/components/app/skeletons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePeople } from "@/lib/client/hooks";
import { ApiClientError, get } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import type { Enum } from "@/lib/client/types";
import type { DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { highlight } from "@/lib/shared/wql/suggest";
import { PIECE_CLASS, WqlInput } from "./wql-input";
import { useValueSource, useWqlNames } from "./values";

export const DEFAULT_WIDGET_WQL = "assignee = me() AND statusCategory != Done ORDER BY updated DESC";

type Row = { id: string; key: string; number: number; title: string; project_key: string; status_id: string; status_category: Enum<"status_category">; assignee_id: string | null };
type Answer = { kind: "ticket"; items: Row[]; total: number; statuses: { id: string; name: string; category: Enum<"status_category">; color: string | null }[] } | { kind: "doc" | "form"; items: unknown[]; total: number };

/** WL-31: a dashboard / My work card with the tickets a WQL query finds. */
export function WqlWidget({ w, label }: { w: DashboardWidget; label: string }) {
  const q = w.wql?.trim() || DEFAULT_WIDGET_WQL;
  const base = w.size === "m" ? 8 : 15;
  const limit = FIT_FETCH;
  const res = useQuery({
    queryKey: ["wql", "widget", q, limit],
    queryFn: ({ signal }) => get<Answer>(`/wql?q=${encodeURIComponent(q)}&limit=${limit}`, signal),
    retry: false,
    refetchInterval: 60_000,
  });
  const sheet = useItemSheet();
  const { data: people } = usePeople();
  const person = new Map((people ?? []).map((p) => [p.user_id, p]));
  const open = `/search?wql=${encodeURIComponent(q)}`;
  const d = res.data;

  return (
    <Widget
      title={label}
      description={
        <span className="block truncate font-mono text-xs" title={q}>
          {highlight(q).map((p, i) => (
            <span key={i} className={PIECE_CLASS[p.kind]}>{p.text}</span>
          ))}
        </span>
      }
      refreshing={res.isFetching && !res.isLoading}
      actions={<Button asChild variant="ghost" size="sm" className="h-7 text-xs"><Link href={open}>Open all</Link></Button>}
      fill
    >
      <div data-testid="wql-widget" className="flex min-h-0 flex-1 flex-col">
        {res.isLoading ? (
          <TicketRowsSkeleton />
        ) : res.error ? (
          res.error instanceof ApiClientError && res.error.status === 400 ? (
            <p className="text-sm text-destructive">{res.error.message} Choose Customise, then the query button, to fix it.</p>
          ) : (
            <WidgetError error={res.error} />
          )
        ) : !d || d.kind !== "ticket" ? (
          <p className="text-sm text-muted-foreground">This card shows tickets. Open the query in Advanced search to see docs or forms.</p>
        ) : d.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No tickets match.</p>
        ) : (
          <FitRows
            items={d.items}
            base={base}
            after={(n) => (
              <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                {n} of {d.total}
                {d.total > n ? <> · <Link href={open} className="text-primary hover:underline">see all</Link></> : null}
              </p>
            )}
          >
            {(shown) => (
            <ul className="divide-y">
              {shown.map((it) => {
                const st = d.statuses.find((s) => s.id === it.status_id);
                const a = it.assignee_id ? person.get(it.assignee_id) : null;
                return (
                  <li key={it.id} data-fit-row>
                    <button type="button" onClick={() => sheet.open(it.project_key, it.number)} className="flex w-full min-w-0 items-center gap-2 py-1.5 text-left text-sm hover:text-foreground">
                      {st ? <StatusIcon category={st.category} color={st.color} className="shrink-0" /> : null}
                      <ItemKey done={it.status_category === "done"} className="shrink-0">{it.key}</ItemKey>
                      <span className={cn("min-w-0 flex-1 truncate", it.status_category === "done" && "text-muted-foreground")}>{it.title}</span>
                      <UserAvatar user={a ?? null} size="xs" />
                    </button>
                  </li>
                );
              })}
            </ul>
            )}
          </FitRows>
        )}
      </div>
    </Widget>
  );
}

/** Customise: the query for a WQL card. */
export function WqlWidgetMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
  const names = useWqlNames();
  const { data: people } = usePeople();
  const values = useValueSource(names.data, people);
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Edit the query"><SquareCode /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Edit the query</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(36rem,90vw)]">
        <p className="mb-2 text-sm font-medium">WQL query</p>
        <WqlInput value={w.wql?.trim() || DEFAULT_WIDGET_WQL} onRun={(wql) => onChange({ ...w, wql })} values={values} customFields={names.data?.custom_fields} autoFocus />
        <p className="mt-2 text-xs text-muted-foreground">Press Enter to save the query.</p>
      </PopoverContent>
    </Popover>
  );
}
