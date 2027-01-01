"use client";

import Link from "@/components/app/link";
import { useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Activity, FilterX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { SystemAvatar, UserAvatar } from "@/components/common/user-avatar";
import { get, qs } from "@/lib/client/api";
import { usePeople, useProjects } from "@/lib/client/hooks";
import { sk, type ActivityEntry } from "./hooks";
import { SettingsPage } from "./settings-nav";
import { ENTITY_FILTERS, describeActivity } from "./activity-describe";

type Filters = { actor?: string; entity?: string; project?: string; from?: string; to?: string };
type Page = { entries: ActivityEntry[]; has_more: boolean };

/** Local date string (YYYY-MM-DD) to the start of that day in the browser's time zone, as ISO. */
function dayStart(d: string | undefined, addDays = 0) {
  if (!d) return undefined;
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y!, m! - 1, day! + addDays).toISOString();
}

export function ActivitySettings() {
  const [f, setF] = useState<Filters>({});
  const { data: people = [] } = usePeople();
  const { data: projects = [] } = useProjects();
  const query = useInfiniteQuery({
    queryKey: sk.activity(f as Record<string, string | undefined>),
    initialPageParam: null as { before: string; before_id: string } | null,
    queryFn: ({ pageParam, signal }) =>
      get<Page>(
        `/admin/activity${qs({ actor: f.actor, entity: f.entity, project: f.project, from: dayStart(f.from), to: dayStart(f.to, 1), before: pageParam?.before, before_id: pageParam?.before_id, limit: 50 })}`,
        signal,
      ),
    getNextPageParam: (last) => {
      const e = last.entries.at(-1);
      return last.has_more && e ? { before: e.created_at, before_id: e.id } : undefined;
    },
  });
  const entries = useMemo(() => query.data?.pages.flatMap((p) => p.entries) ?? [], [query.data]);
  const groups = useMemo(() => {
    const out: { day: string; items: ActivityEntry[] }[] = [];
    for (const e of entries) {
      const day = new Date(e.created_at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
      if (out.at(-1)?.day === day) out.at(-1)!.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [entries]);
  const set = (k: keyof Filters, v: string | undefined) => setF((x) => ({ ...x, [k]: v && v !== "all" ? v : undefined }));
  const hasFilters = Object.values(f).some(Boolean);

  return (
    <SettingsPage title="Activity" description="Who changed which ticket, doc, setting or permission, and when. Entries can't be edited or deleted.">
      <div className="@container">
      <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
        <Select value={f.actor ?? "all"} onValueChange={(v) => set("actor", v)}>
          <SelectTrigger className="w-full" aria-label="Person"><SelectValue placeholder="Anyone" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Anyone</SelectItem>
            {people.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.display_name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={f.entity ?? "all"} onValueChange={(v) => set("entity", v)}>
          <SelectTrigger className="w-full" aria-label="What changed"><SelectValue placeholder="Everything" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            {ENTITY_FILTERS.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={f.project ?? "all"} onValueChange={(v) => set("project", v)}>
          <SelectTrigger className="w-full" aria-label="Project"><SelectValue placeholder="All projects" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex min-w-0 items-center gap-1.5 @lg:col-span-2 @5xl:col-span-1">
          <Input type="date" value={f.from ?? ""} max={f.to} onChange={(e) => set("from", e.target.value)} className="w-full min-w-0 @5xl:w-36" aria-label="From date" />
          <span className="text-xs text-muted-foreground">to</span>
          <Input type="date" value={f.to ?? ""} min={f.from} onChange={(e) => set("to", e.target.value)} className="w-full min-w-0 @5xl:w-36" aria-label="To date" />
        </div>
        {hasFilters ? (
          <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={() => setF({})}><FilterX /> Clear</Button>
        ) : <span className="hidden @5xl:block" />}
      </div>
      </div>

      <div className="rounded-xl border bg-card">
        {query.isLoading ? (
          <div className="divide-y">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3"><Skeleton className="size-6 rounded-full" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-3 w-12" /></div>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Activity /></EmptyMedia>
              <EmptyTitle>{hasFilters ? "Nothing matches these filters" : "No activity yet"}</EmptyTitle>
              <EmptyDescription>{hasFilters ? "Try a wider date range or another person." : "Changes to tickets, docs and settings show up here."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          groups.map((g) => (
            <div key={g.day}>
              <div className="sticky top-12 z-[1] border-b bg-muted/60 px-4 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur first:rounded-t-xl">{g.day}</div>
              <ul className="divide-y">
                {g.items.map((e) => <Row key={e.id} e={e} />)}
              </ul>
            </div>
          ))
        )}
        {query.hasNextPage ? (
          <div className="border-t p-3 text-center">
            <Button variant="ghost" size="sm" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
              {query.isFetchingNextPage ? <ButtonSpinner /> : null} Load older activity
            </Button>
          </div>
        ) : null}
      </div>
    </SettingsPage>
  );
}

function Row({ e }: { e: ActivityEntry }) {
  const { verb, target } = describeActivity(e);
  const href = e.item && e.project ? `/p/${e.project.key}/items/${e.item.number}` : e.entity_type === "projects" && e.project ? `/p/${e.project.key}` : null;
  const time = new Date(e.created_at);
  // Rows written by server jobs (setup, accepting an invite) have no actor; a new profile "joins" by itself.
  const actorName = e.actor?.display_name ?? (e.actor_label === "github" ? "GitHub" : e.actor_label === "bitbucket" ? "Bitbucket" : e.actor_label === "form" ? "A form" : e.actor_label === "automation" ? (e.actor_detail ? `Workloop · ${e.actor_detail}` : "Workloop") : null) ?? (e.entity_type === "profiles" && e.action === "insert" && e.label ? e.label : "Workloop");
  return (
    <li className="flex items-start gap-3 px-4 py-2 text-sm">
      {e.actor || (e.actor_label && e.actor_label !== "automation") || (actorName !== "Workloop" && e.actor_label !== "automation") ? <UserAvatar user={e.actor ?? { display_name: actorName, user_id: e.entity_id ?? "system" }} size="sm" className="mt-0.5" /> : <SystemAvatar size="sm" className="mt-0.5" />}
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="font-medium">{actorName}</span>{" "}
        <span className="text-muted-foreground">{verb}</span>
        {target ? (
          <>
            {" "}
            {href ? <Link href={href} className="font-medium hover:underline">{target}</Link> : <span className="font-medium">{target}</span>}
          </>
        ) : null}
        {e.project && !e.item && e.entity_type !== "projects" ? <span className="text-muted-foreground"> in {e.project.name}</span> : null}
      </p>
      <time dateTime={e.created_at} title={time.toLocaleString()} className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
        {time.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
      </time>
    </li>
  );
}
