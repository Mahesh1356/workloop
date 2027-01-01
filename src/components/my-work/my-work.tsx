"use client";

import { ExportMyWorkButton } from "@/components/items/export-tickets";
import { ClipRows } from "@/components/dashboard/fit-rows";
import { useMemo, useState, type ReactNode } from "react";
import {
  AlarmClock, ArrowRight, CalendarDays, CalendarRange, Check, CheckCircle2, Inbox as InboxIcon, LayoutGrid, ListFilter, RotateCcw, Search, Sun,
  Target, TrendingUp, Zap,
} from "lucide-react";
import Link from "@/components/app/link";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { Chip, CountBadge, ItemKey } from "@/components/common/chips";
import { PriorityIcon, ProjectIcon, StatusIcon } from "@/components/common/item-meta";
import { PageHeader, PageIcon } from "@/components/common/page";
import { StatCard } from "@/components/common/stat-card";
import { ActorAvatar } from "@/components/common/user-avatar";
import { inboxPanel } from "@/components/notifications/inbox-panel";
import { AddWidget, ExtraWidgets, WidgetGrid, type Board } from "@/components/dashboard/custom-dashboard";
import { Widget } from "@/components/dashboard/widgets";
import { useMyWorkList, useNotifications, type MyWorkSprint } from "@/components/items/hooks";
import { useItemSheet } from "@/components/items/item-sheet";
import { noticeActor, notificationText } from "@/components/items/notifications";
import type { ItemRow } from "@/components/items/types";
import { useSaveUiLayout, useUiLayout } from "@/components/projects/layout-hooks";
import { can } from "@/components/settings/roles-hooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TicketRowsSkeleton } from "@/components/app/skeletons";
import { Switch } from "@/components/ui/switch";
import { useMe } from "@/lib/client/hooks";
import { MY_WORK_KINDS, defaultMyWork, isPageCard, type DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { addDays, formatPlainDate, relativeTime, todayUtc } from "@/lib/shared/dates";
import {
  CATEGORIES, DUE_BUCKETS, MY_WORK_GROUPS, MY_WORK_SCOPES, MY_WORK_SORTS, PRIORITIES, applyView, dueBucket, filterCount, groupRows, readView,
  type DueBucket, type MyWorkView,
} from "@/lib/shared/my-work";
import { cn } from "@/lib/utils";
import { progressColor } from "@/lib/shared/progress-tone";
import { TONE } from "@/lib/shared/tones";
import { Progress } from "@/components/ui/progress";

// Red late, yellow today, blue this week, violet later, grey none, green done.
const BUCKET_LOOK: Record<DueBucket | "done", { icon: typeof Sun; tone: string; color: string }> = {
  overdue: { icon: AlarmClock, tone: "text-destructive", color: TONE.danger },
  today: { icon: Sun, tone: "text-warning", color: TONE.warning },
  week: { icon: CalendarDays, tone: "text-info", color: TONE.info },
  later: { icon: CalendarRange, tone: "text-muted-foreground", color: TONE.neutral },
  none: { icon: CalendarRange, tone: "text-muted-foreground", color: TONE.neutral },
  done: { icon: CheckCircle2, tone: "text-success", color: TONE.success },
};
const CATEGORY_LABEL = { todo: "To do", in_progress: "In progress", done: "Done" } as const;
const PRIORITY_LABEL = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low", none: "No priority" } as const;
const GROUP_SHOWN = 15;

function useDates() {
  const today = todayUtc();
  return { today, weekEnd: addDays(today, 7) };
}

/** My work: widgets each person arranges (Customise), like the dashboard. */
export function MyWork() {
  useCrumbs([{ label: "My work" }]);
  const { data: me } = useMe();
  const layout = useUiLayout();
  const save = useSaveUiLayout();
  const [editing, setEditing] = useState(false);
  const saved = layout.data?.my_work ?? null;
  const widgets = saved ?? defaultMyWork();
  const setWidgets = (next: DashboardWidget[]) => save.mutate({ my_work: next });
  const setOptions = (id: string, options: Partial<MyWorkView>) => setWidgets(widgets.map((w) => (w.id === id ? { ...w, options } : w)));
  const board: Board = { filter: { range: { preset: "90d" }, where: [{ field: "assignee", op: "is", values: ["me"] }] }, widgets };
  const dashboards = can(me, "dashboard.view");

  const first = me?.user.display_name.split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const render = (w: DashboardWidget): ReactNode => {
    switch (w.kind) {
      case "mw_counts": return <CountsCard />;
      case "mw_tickets": return <TicketListCard w={w} onOptions={(o) => setOptions(w.id, o)} />;
      case "mw_inbox": return <InboxCard />;
      case "mw_upcoming": return <UpcomingCard />;
      case "mw_sprints": return <SprintsCard />;
      case "mw_week": return <WeekCard />;
      default: return null;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        contained
        icon={<PageIcon icon={Target} />}
        title={first ? `${greeting}, ${first}` : "My work"}
        description="Your tickets across every project"
        stackUntil="lg"
        actions={
          <>
            {editing ? (
              <>
                {saved ? <Button variant="ghost" size="sm" onClick={() => setWidgets(defaultMyWork())}><RotateCcw /> Reset</Button> : null}
                <AddWidget dash={board} kinds={MY_WORK_KINDS} where="page" allowed={(k) => isPageCard(k) || k === "wql" || dashboards} onAdd={(w) => setWidgets([...widgets, w])} />
              </>
            ) : null}
            <Button variant={editing ? "default" : "outline"} size="sm" onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
              {editing ? <><Check /> Done</> : <><LayoutGrid /> Customise</>}
            </Button>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto">
        <div className="page-width space-y-4 px-4 py-4 md:px-6 md:py-6">
          {editing ? <p className="text-xs text-muted-foreground">Your own layout. Drag the grip to move a widget; charts you add show only your tickets.</p> : null}
          <ExtraWidgets.Provider value={render}>
            <WidgetGrid dash={board} editing={editing} onWidgets={setWidgets} onEdit={() => setEditing(true)} canEdit emptyText="My work is empty" />
          </ExtraWidgets.Provider>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

function CountsCard() {
  const { data, isLoading } = useMyWorkList("assigned", 0);
  const { today, weekEnd } = useDates();
  const counts = useMemo(() => {
    const c: Record<DueBucket, number> = { overdue: 0, today: 0, week: 0, later: 0, none: 0 };
    for (const it of data?.items ?? []) c[dueBucket(it.due_date, today, weekEnd)]++;
    return c;
  }, [data, today, weekEnd]);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {DUE_BUCKETS.slice(0, 4).map((b) => (
        <StatCard key={b.value} label={b.label} icon={BUCKET_LOOK[b.value].icon} tone={counts[b.value] ? BUCKET_LOOK[b.value].color : TONE.neutral}
          loading={isLoading} value={counts[b.value]} alert={b.value === "overdue" && counts.overdue > 0} />
      ))}
    </div>
  );
}

function TicketListCard({ w, onOptions }: { w: DashboardWidget; onOptions: (o: Partial<MyWorkView>) => void }) {
  const view = readView(w.options);
  const set = (patch: Partial<MyWorkView>) => onOptions({ ...view, ...patch });
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { data, isPending, isPlaceholderData } = useMyWorkList(view.scope, view.done_days);
  const { today, weekEnd } = useDates();
  const sheet = useItemSheet();
  const rows = useMemo(() => data?.items ?? [], [data]);
  const shown = useMemo(() => applyView(rows, view, q, today, weekEnd), [rows, view, q, today, weekEnd]);
  const groups = useMemo(() => groupRows(shown, view.group, today, weekEnd), [shown, view.group, today, weekEnd]);
  const projects = useMemo(() => [...new Map(rows.map((r) => [r.project_id, { id: r.project_id, name: r.project_name ?? r.project_key }])).values()], [rows]);
  const scopeLabel = MY_WORK_SCOPES.find((s) => s.value === view.scope)!.label;
  const n = filterCount(view);

  return (
    <Widget
      title={w.title || scopeLabel}
      description={`${shown.length} ${shown.length === 1 ? "ticket" : "tickets"}${view.done_days ? `, with ones done in the last ${view.done_days} days` : ", open"}${n ? ` · ${n} ${n === 1 ? "filter" : "filters"}` : ""}`}
      refreshing={isPlaceholderData}
      fill
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b pb-3">
        <Select value={view.scope} onValueChange={(v) => set({ scope: v as MyWorkView["scope"] })}>
          <SelectTrigger size="sm" className="order-1 min-w-0 flex-1 sm:order-none sm:w-40 sm:flex-none" aria-label="Which tickets"><SelectValue /></SelectTrigger>
          <SelectContent>{MY_WORK_SCOPES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="relative order-3 basis-full sm:order-none sm:min-w-32 sm:flex-1 sm:basis-0">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search these tickets" className="h-8 pl-7 text-ui" />
        </div>
        <div className="order-2 sm:order-none"><FiltersButton view={view} set={set} projects={projects} count={n} /></div>
        <Select value={view.group} onValueChange={(v) => set({ group: v as MyWorkView["group"] })}>
          <SelectTrigger size="sm" className="order-4 min-w-0 flex-1 sm:order-none sm:w-auto sm:flex-none" aria-label="Group by"><span className="text-muted-foreground">Group:</span> <SelectValue /></SelectTrigger>
          <SelectContent>{MY_WORK_GROUPS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={view.sort} onValueChange={(v) => set({ sort: v as MyWorkView["sort"] })}>
          <SelectTrigger size="sm" className="order-5 min-w-0 flex-1 sm:order-none sm:w-auto sm:flex-none" aria-label="Sort by"><span className="text-muted-foreground">Sort:</span> <SelectValue /></SelectTrigger>
          <SelectContent>{MY_WORK_SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="order-6 sm:order-none"><ExportMyWorkButton rows={shown} title={w.title || scopeLabel} /></div>
      </div>
      <ClipRows base={Infinity} className="pt-3" after={(hidden) => (hidden ? <p className="mt-2 text-xs text-muted-foreground">{hidden} more {hidden === 1 ? "ticket" : "tickets"}. Make the card taller to see them.</p> : null)}>
      <div className="space-y-4">
        {isPending ? (
          <TicketRowsSkeleton rows={6} rowClassName="py-2.5" />
        ) : !shown.length ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <CheckCircle2 className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">{rows.length ? "No tickets match" : view.scope === "assigned" ? "Nothing on your plate" : "No tickets here"}</p>
            <p className="text-xs text-muted-foreground">
              {rows.length ? "Try fewer filters or a different search." : view.scope === "watching" ? "Watch a ticket from its page to follow it here." : "Tickets show up here as soon as there are some."}
            </p>
            {rows.length && (n || q) ? (
              <Button size="sm" variant="outline" onClick={() => { setQ(""); set({ projects: [], priorities: [], categories: [], due: [], blocked: false }); }}>Clear filters</Button>
            ) : null}
          </div>
        ) : (
          groups.map((g) => {
            const look = view.group === "due" ? BUCKET_LOOK[g.key as DueBucket | "done"] : null;
            const open = expanded[g.key] || g.rows.length <= GROUP_SHOWN;
            return (
              <section key={g.key}>
                {view.group !== "none" ? (
                  <h3 data-fit-row data-fit-extra className={cn("mb-2 flex items-center gap-2 text-ui font-medium", look?.tone)}>
                    {look ? <look.icon className="size-4" /> : null}
                    {g.label}
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">{g.rows.length}</span>
                  </h3>
                ) : null}
                <div className="overflow-hidden rounded-lg border">
                  {(open ? g.rows : g.rows.slice(0, GROUP_SHOWN)).map((it) => (
                    <TicketRow key={it.id} it={it} today={today} onOpen={() => sheet.open(it.project_key, it.number)} />
                  ))}
                </div>
                {!open ? (
                  <Button data-fit-row data-fit-extra variant="ghost" size="sm" className="mt-1 text-muted-foreground" onClick={() => setExpanded((e) => ({ ...e, [g.key]: true }))}>
                    Show all {g.rows.length}
                  </Button>
                ) : null}
              </section>
            );
          })
        )}
      </div>
      </ClipRows>
    </Widget>
  );
}

function TicketRow({ it, today, onOpen }: { it: ItemRow; today: string; onOpen: () => void }) {
  const late = !!it.due_date && it.due_date < today && it.status_category !== "done";
  return (
    <button
      type="button"
      data-fit-row
      onClick={onOpen}
      className="flex w-full items-center gap-2.5 border-t px-3 py-2.5 text-left text-ui transition-colors first:border-t-0 hover:bg-accent/50 sm:gap-3"
    >
      <StatusIcon category={it.status_category} />
      <ProjectIcon project={{ key: it.project_key, color: it.project_color ?? null, icon: it.project_icon ?? null }} className="hidden size-4 text-[8px] sm:inline-flex" />
      <ItemKey className="sm:w-16">{it.key}</ItemKey>
      <span className={cn("min-w-0 flex-1 truncate font-medium", it.status_category === "done" && "text-muted-foreground line-through")}>{it.title}</span>
      {it.is_blocked ? <Chip tone="danger" className="hidden sm:inline-flex">Blocked</Chip> : null}
      <span className="hidden max-w-32 truncate text-xs text-muted-foreground md:inline">{it.project_name}</span>
      <PriorityIcon priority={it.priority} id={it.priority_id} className="size-3.5" />
      {it.due_date ? (
        <span className={cn("shrink-0 text-right text-xs tabular-nums sm:w-14", late ? "text-destructive" : "text-muted-foreground")}>{formatPlainDate(it.due_date)}</span>
      ) : (
        <span className="hidden w-14 shrink-0 sm:block" />
      )}
    </button>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Label className="flex cursor-pointer items-center gap-2 py-1 text-ui font-normal">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      {label}
    </Label>
  );
}

function toggleIn<T>(list: readonly T[], v: T, on: boolean): T[] {
  return on ? [...new Set([...list, v])] : list.filter((x) => x !== v);
}

function FiltersButton({ view, set, projects, count }: {
  view: MyWorkView; set: (p: Partial<MyWorkView>) => void; projects: { id: string; name: string }[]; count: number;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={count ? "secondary" : "outline"} size="sm"><ListFilter /> Filters{count ? ` · ${count}` : ""}</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-72 space-y-4 overflow-y-auto">
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Due</legend>
          {DUE_BUCKETS.map((b) => <Toggle key={b.value} label={b.label} checked={view.due.includes(b.value)} onChange={(on) => set({ due: toggleIn(view.due, b.value, on) })} />)}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Priority</legend>
          {PRIORITIES.map((p) => <Toggle key={p} label={PRIORITY_LABEL[p]} checked={view.priorities.includes(p)} onChange={(on) => set({ priorities: toggleIn(view.priorities, p, on) })} />)}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Status</legend>
          {CATEGORIES.map((c) => <Toggle key={c} label={CATEGORY_LABEL[c]} checked={view.categories.includes(c)} onChange={(on) => set({ categories: toggleIn(view.categories, c, on) })} />)}
        </fieldset>
        {projects.length > 1 ? (
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-muted-foreground">Project</legend>
            {projects.map((p) => <Toggle key={p.id} label={p.name} checked={view.projects.includes(p.id)} onChange={(on) => set({ projects: toggleIn(view.projects, p.id, on) })} />)}
          </fieldset>
        ) : null}
        <div className="space-y-2 border-t pt-3">
          <Label className="flex cursor-pointer items-center justify-between gap-2 text-ui font-normal">
            Blocked only <Switch checked={view.blocked} onCheckedChange={(v) => set({ blocked: v })} />
          </Label>
          <div className="flex items-center justify-between gap-2 text-ui">
            <span>Show done</span>
            <Select value={String(view.done_days)} onValueChange={(v) => set({ done_days: Number(v) as MyWorkView["done_days"] })}>
              <SelectTrigger size="sm" className="w-36" aria-label="Show done tickets"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0">No</SelectItem>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {count ? (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => set({ projects: [], priorities: [], categories: [], due: [], blocked: false })}>Clear filters</Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function InboxCard() {
  const { data, isLoading } = useNotifications();
  const sheet = useItemSheet();
  const list = data?.pages[0]?.notifications ?? [];
  const unread = data?.pages[0]?.unread ?? 0;
  return (
    <section className="flex min-w-0 flex-col rounded-xl border bg-card shadow-xs">
      <div className="flex items-center gap-2 border-b px-4 pt-4 pb-3 md:px-5">
        <InboxIcon className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">Notifications</span>
        {unread ? <CountBadge className="bg-primary/10 text-primary">{unread}</CountBadge> : null}
        <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground" onClick={inboxPanel.open}>
          See all <ArrowRight />
        </Button>
      </div>
      {isLoading ? (
        <TicketRowsSkeleton rows={4} className="px-3" />
      ) : list.length ? (
        <ClipRows base={8}>
        <div>
          {list.map((n) => (
            <button
              key={n.id}
              data-fit-row
              type="button"
              disabled={!n.project_key || !n.item_number}
              onClick={() => n.project_key && n.item_number && sheet.open(n.project_key, n.item_number)}
              className="flex w-full items-start gap-2.5 border-t px-4 py-2.5 text-left first:border-t-0 hover:bg-accent/50 md:px-5"
            >
              <ActorAvatar actor={n.actor_id ? { user_id: n.actor_id, display_name: n.actor_name, avatar_path: n.actor_avatar_path } : null} size="xs" className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-ui leading-snug">
                  <span className="font-medium">{noticeActor(n)}</span> {notificationText(n.kind, n.changes)}{" "}
                  <span className={cn("text-muted-foreground", n.project_key && n.item_number && "font-mono text-xs whitespace-nowrap")}>{n.project_key && n.item_number ? `${n.project_key}-${n.item_number}` : n.title}</span>
                </span>
                <span className="text-2xs text-muted-foreground">{relativeTime(n.created_at)}</span>
              </span>
              {!n.read_at ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
            </button>
          ))}
        </div>
        </ClipRows>
      ) : (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">No notifications yet.</p>
      )}
    </section>
  );
}

function UpcomingCard() {
  const { data, isPending } = useMyWorkList("assigned", 0);
  const { today } = useDates();
  const sheet = useItemSheet();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const byDay = useMemo(() => {
    const m = new Map<string, ItemRow[]>();
    for (const it of data?.items ?? []) if (it.due_date && it.due_date >= today && it.due_date <= days[13]!) m.set(it.due_date, [...(m.get(it.due_date) ?? []), it]);
    return m;
  }, [data, today, days]);
  const total = [...byDay.values()].reduce((n, l) => n + l.length, 0);
  return (
    <Widget title="Coming up" description={`${total} due in the next two weeks`}>
      <div>
        {isPending ? <Skeleton className="h-32" /> : (
          <ol className="grid grid-cols-7 gap-1.5">
            {days.map((d) => {
              const list = byDay.get(d) ?? [];
              const weekday = new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
              return (
                <li key={d} className={cn("min-h-20 rounded-lg border p-1.5 text-2xs", d === today && "border-primary/40 bg-primary/5", !list.length && d !== today && "border-dashed bg-muted/30")}>
                  <div className="flex items-baseline justify-between gap-1 text-muted-foreground">
                    <span>{weekday}</span><span className="tabular-nums">{d.slice(8)}</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {list.slice(0, 3).map((it) => (
                      <button key={it.id} type="button" title={`${it.key} ${it.title}`} onClick={() => sheet.open(it.project_key, it.number)}
                        className="block w-full truncate rounded bg-muted px-1 py-0.5 text-left font-mono hover:bg-accent">{it.key}</button>
                    ))}
                    {list.length > 3 ? <span className="block text-muted-foreground">+{list.length - 3} more</span> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Widget>
  );
}

function SprintsCard() {
  const { data, isPending } = useMyWorkList("assigned", 30);
  const { today } = useDates();
  const sprints = (data?.sprints ?? []) as MyWorkSprint[];
  const items = data?.items ?? [];
  return (
    <Widget title="Your sprints" description="Running sprints with your tickets">
      <div className="space-y-3">
        {isPending ? <Skeleton className="h-24" /> : !sprints.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">None of your tickets are in a running sprint.</p>
        ) : sprints.map((s) => {
          const mine = items.filter((i) => i.sprint_id === s.id);
          const done = mine.filter((i) => i.status_category === "done").length;
          const left = s.end_at ? Math.ceil((Date.parse(s.end_at) - Date.parse(`${today}T00:00:00Z`)) / 86400_000) : null;
          const key = mine[0]?.project_key;
          const p = mine.length ? Math.round((done / mine.length) * 100) : 0;
          return (
            <div key={s.id} className="space-y-1.5">
              <div className="flex items-center gap-2 text-ui">
                <Zap className="size-3.5 shrink-0 text-status-progress" />
                {key ? <Link href={`/p/${key}/backlog`} className="min-w-0 flex-1 truncate font-medium hover:underline">{s.name}</Link> : <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>}
                <span className="shrink-0 text-xs text-muted-foreground">{left == null ? "" : left < 0 ? "Ended" : `${left}d left`}</span>
              </div>
              <Progress value={p} color={progressColor(p, { late: left != null && left < 0 })} />
              <p className="text-xs text-muted-foreground">{done} of your {mine.length} done</p>
            </div>
          );
        })}
      </div>
    </Widget>
  );
}

function WeekCard() {
  const { data, isPending } = useMyWorkList("assigned", 7);
  const done = (data?.items ?? []).filter((i) => i.status_category === "done");
  const points = done.reduce((n, i) => n + (i.story_points ?? 0), 0);
  return (
    <Widget title="Your week" description="Finished in the last 7 days">
      <div className="space-y-3">
        {isPending ? <Skeleton className="h-20" /> : (
          <>
            <p className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums">{done.length}</span>
              <span className="text-sm text-muted-foreground">{done.length === 1 ? "ticket" : "tickets"}{points ? ` · ${points} points` : ""}</span>
            </p>
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link href="/dashboard/people/me"><TrendingUp /> Your work over time</Link>
            </Button>
          </>
        )}
      </div>
    </Widget>
  );
}
