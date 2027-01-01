"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Link2, Plus, TriangleAlert, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { UserAvatar } from "@/components/common/user-avatar";
import { Picker, PropButton, personName } from "@/components/items/pickers";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe, usePeople } from "@/lib/client/hooks";
import { errorText } from "@/lib/client/action-toast";
import type { PersonLite } from "@/lib/client/types";
import {
  PROVIDER_NAME,
  itemLabel,
  meetingsNow,
  meetingsOn,
  monthGrid,
  monthStart,
  peopleIn,
  plusDays,
  type CalendarItem,
  type MeetingProvider,
} from "@/lib/shared/meetings";
import { cn } from "@/lib/utils";
import { AccountsDialog } from "./accounts-dialog";
import { EventDialog } from "./event-dialog";
import { useCalendarItems, useCalendarState } from "./hooks";
import { MeetingDialog } from "./meeting-dialog";
import { ScheduleDialog } from "./schedule-dialog";

/** How many items a day shows before "+N more". */
const PER_DAY = 3;
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(undefined, o);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The current time, moving on every 30 seconds, so "now" stays true while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Faces({ ids, people, max = 5 }: { ids: string[]; people: PersonLite[] | undefined; max?: number }) {
  const names = ids.map((id) => personName(people, id)?.display_name ?? "Someone");
  return (
    <span className="flex items-center" title={names.join(", ")}>
      <span className="sr-only">With {names.join(", ")}</span>
      <span aria-hidden className="flex -space-x-1.5">
        {ids.slice(0, max).map((id) => (
          <UserAvatar key={id} user={personName(people, id)} size="xs" className="ring-2 ring-card" />
        ))}
      </span>
      {ids.length > max ? (
        <span aria-hidden className="ml-1 text-2xs text-muted-foreground">
          +{ids.length - max}
        </span>
      ) : null}
    </span>
  );
}

/** Whole-day and out-of-office items first, then by start time. */
const order = (a: CalendarItem, b: CalendarItem) =>
  Number(b.all_day) - Number(a.all_day) || Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id);

/** What a chip says: the time (unless it's all day) and the title, "Meeting", or "Out of office · Name". */
function chipText(i: CalendarItem, people: PersonLite[] | undefined) {
  if (i.kind === "out_of_office") {
    const who = personName(people, i.attendee_ids[0])?.display_name ?? "Someone";
    return { when: i.all_day ? null : time(i.starts_at), what: i.in_it && i.title ? `${i.title} (out of office)` : `Out of office · ${who}` };
  }
  return { when: i.all_day ? null : time(i.starts_at), what: itemLabel(i) };
}

/** /calendar: the month's meetings and out of office for the team, who is in them, and scheduling (WL-57, WL-58). */
export function CalendarView() {
  useCrumbs([{ label: "Calendar" }]);
  const now = useNow();
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const [only, setOnly] = useState<string[]>([]);
  const [scheduling, setScheduling] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const { data: me } = useMe();
  const { data: people } = usePeople();
  const state = useCalendarState();
  const days = useMemo(() => monthGrid(month), [month]);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const range = useCalendarItems(first, plusDays(last, 1));
  const today = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()), [now]);
  const todays = useCalendarItems(today, plusDays(today, 1));

  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openMeetingId = params.get("meeting");
  const openEventId = params.get("event");
  const open = (i: CalendarItem | null) =>
    router.replace(i ? `${pathname}?${i.source === "workloop" ? "meeting" : "event"}=${i.id}` : pathname, { scroll: false });

  // Back from Google, Microsoft or Zoom: say how it went, then clean the address.
  const connected = params.get("connected");
  const problem = params.get("connect_error");
  useEffect(() => {
    if (!connected && !problem) return;
    if (problem) toast.error("Couldn't connect the account", { id: "calendar-connect", description: problem.slice(0, 300) });
    else if (connected && connected in PROVIDER_NAME) {
      toast.success(`${PROVIDER_NAME[connected as MeetingProvider]} is connected`, {
        id: "calendar-connect",
        description: connected === "zoom" ? "You can schedule Zoom meetings now." : "Your meetings show on the Calendar in a moment.",
      });
    }
    router.replace(pathname, { scroll: false });
  }, [connected, problem, router, pathname]);

  const keep = useMemo(() => {
    const want = new Set(only);
    return (i: CalendarItem) => !want.size || peopleIn(i).some((id) => want.has(id));
  }, [only]);
  const items = useMemo(() => (range.data ?? []).filter(keep).sort(order), [range.data, keep]);
  const live = meetingsNow(todays.data ?? [], now).filter((i) => i.kind === "meeting" && !i.all_day);
  const members = (people ?? []).filter((p) => p.workspace_role !== "guest");
  const providers = state.data ?? [];
  const ready = providers.some((p) => p.available && p.connected && !p.connected.expired);
  const showsMine = providers.some((p) => p.calendar);
  const canShow = providers.some((p) => p.provider !== "zoom" && p.available);
  const syncProblem = providers.find((p) => p.calendar && p.sync_error);
  const isThisMonth = month.getTime() === monthStart(now).getTime();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Calendar"
        description="Your team's meetings and out of office, from Workloop and everyone's calendars."
        icon={<PageIcon icon={CalendarDays} />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAccounts(true)}>
              <Link2 /> Accounts
            </Button>
            <Button size="sm" disabled={!state.data} onClick={() => (ready ? setScheduling(true) : setAccounts(true))}>
              <Plus /> New meeting
            </Button>
          </>
        }
      />
      <PageBody className="space-y-4">
        {state.data && canShow && !showsMine ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-ui">
            <p className="min-w-0 flex-1 text-muted-foreground">Connect your calendar so your meetings show here too.</p>
            <Button size="sm" variant="outline" onClick={() => setAccounts(true)}>
              Connect
            </Button>
          </div>
        ) : null}
        {syncProblem ? (
          <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
            <TriangleAlert className="size-3.5 shrink-0" /> {syncProblem.sync_error}
          </p>
        ) : null}

        {live.length ? (
          <section aria-label="In a meeting now" className="rounded-xl border bg-card p-4 shadow-xs">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden className="size-2 rounded-full bg-success" /> In a meeting now
            </h2>
            <ul className="flex flex-wrap gap-2">
              {live.map((i) => (
                <li key={i.id} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => open(i)}
                    className="flex max-w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-ui transition-colors hover:bg-accent/50"
                  >
                    <Faces ids={peopleIn(i)} people={people} />
                    <span className={cn("truncate font-medium", !i.title && "text-muted-foreground")}>{itemLabel(i)}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">until {time(i.ends_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Picker
              multiple
              align="start"
              placeholder="Show meetings of…"
              value={only}
              onChange={(v) => setOnly(v as string[])}
              options={members.map((p) => ({
                value: p.user_id,
                label: p.user_id === me?.user.user_id ? `${p.display_name} (you)` : p.display_name,
                keywords: [p.email],
                icon: <UserAvatar user={p} size="xs" />,
              }))}
              trigger={
                <PropButton
                  variant="chip"
                  className="h-8"
                  icon={
                    only.length ? (
                      <span aria-hidden className="flex -space-x-1.5">
                        {only.slice(0, 3).map((id) => (
                          <UserAvatar key={id} user={personName(people, id)} size="xs" className="ring-2 ring-card" />
                        ))}
                      </span>
                    ) : (
                      <UsersRound />
                    )
                  }
                  label={only.length === 1 ? (personName(people, only[0])?.display_name ?? "1 person") : only.length ? `${only.length} people` : "Everyone"}
                />
              }
            />
            {only.length ? (
              <Button variant="ghost" size="sm" onClick={() => setOnly([])}>
                Clear
              </Button>
            ) : null}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <h2 className="text-sm font-semibold" aria-live="polite">
              {day(month, { month: "long", year: "numeric" })}
            </h2>
            <Button variant="outline" size="sm" disabled={isThisMonth} onClick={() => setMonth(monthStart(new Date()))}>
              Today
            </Button>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous month"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              >
                <ChevronLeft />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>

        {range.error && !range.data ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-ui">
            <TriangleAlert className="size-5 text-muted-foreground" />
            <p>Couldn&apos;t load the calendar. {errorText(range.error, "")}</p>
            <Button variant="outline" size="sm" onClick={() => range.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <MonthGrid
              days={days}
              month={month}
              today={today}
              items={items}
              loading={range.isLoading}
              dim={range.isPlaceholderData}
              people={people}
              onOpen={open}
            />
            <Agenda
              days={days.filter((d) => d.getMonth() === month.getMonth())}
              today={today}
              items={items}
              loading={range.isLoading}
              people={people}
              now={now}
              onOpen={open}
            />
          </>
        )}
      </PageBody>

      <MeetingDialog id={openMeetingId} onClose={() => open(null)} />
      <EventDialog id={openEventId} onClose={() => open(null)} />
      <AccountsDialog open={accounts} onOpenChange={setAccounts} />
      <ScheduleDialog
        open={scheduling}
        onOpenChange={setScheduling}
        onReconnect={() => {
          setScheduling(false);
          setAccounts(true);
        }}
      />
    </div>
  );
}

type GridProps = {
  days: Date[];
  month: Date;
  today: Date;
  items: CalendarItem[];
  loading: boolean;
  dim: boolean;
  people: PersonLite[] | undefined;
  onOpen: (i: CalendarItem) => void;
};

/** The month as whole weeks (tablets and up). */
function MonthGrid({ days, month, today, items, loading, dim, people, onOpen }: GridProps) {
  const heads = days.slice(0, 7);
  return (
    <div className={cn("hidden overflow-hidden rounded-xl border md:block", dim && "opacity-60")} aria-busy={loading || undefined}>
      <div className="grid grid-cols-7 border-b bg-muted/40" aria-hidden>
        {heads.map((d) => (
          <div key={d.getDay()} className="px-2 py-1.5 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
            {day(d, { weekday: "short" })}
          </div>
        ))}
      </div>
      <ol className="grid grid-cols-7" aria-label={day(month, { month: "long", year: "numeric" })}>
        {days.map((d, n) => {
          const list = meetingsOn(items, d);
          const out = d.getMonth() !== month.getMonth();
          const isToday = sameDay(d, today);
          return (
            <li
              key={d.toISOString()}
              aria-label={`${day(d, { weekday: "long", month: "long", day: "numeric" })}${list.length ? `, ${list.length} ${list.length === 1 ? "item" : "items"}` : ""}`}
              className={cn(
                "flex min-h-28 min-w-0 flex-col gap-1 border-b p-1.5 lg:min-h-32",
                n % 7 !== 6 && "border-r",
                n >= days.length - 7 && "border-b-0",
                out && "bg-muted/30",
              )}
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center self-start rounded-full text-xs tabular-nums",
                  out ? "text-muted-foreground/70" : "text-muted-foreground",
                  isToday && "bg-primary font-semibold text-primary-foreground",
                )}
              >
                {d.getDate()}
              </span>
              {loading ? (
                <Skeleton className="h-5 w-full rounded" />
              ) : (
                <>
                  <ul className="flex min-w-0 flex-col gap-0.5">
                    {list.slice(0, PER_DAY).map((i) => (
                      <li key={i.id}>
                        <Chip i={i} people={people} onOpen={() => onOpen(i)} />
                      </li>
                    ))}
                  </ul>
                  {list.length > PER_DAY ? <More date={d} list={list} people={people} onOpen={onOpen} /> : null}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** One line in a day: time and title (or "Meeting"), coloured by kind. */
function Chip({ i, people, onOpen }: { i: CalendarItem; people: PersonLite[] | undefined; onOpen: () => void }) {
  const t = chipText(i, people);
  const names = peopleIn(i).map((id) => personName(people, id)?.display_name ?? "Someone");
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${t.when ? `${t.when} ` : ""}${t.what}${names.length ? ` · ${names.join(", ")}` : ""}`}
      className={cn(
        "flex w-full min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-left text-xs leading-5 transition-colors",
        i.kind === "out_of_office"
          ? "bg-warning/15 text-foreground hover:bg-warning/25"
          : i.in_it
            ? "bg-brand/10 text-foreground hover:bg-brand/20"
            : "bg-muted text-muted-foreground hover:bg-accent",
      )}
    >
      {t.when ? <span className="shrink-0 text-2xs tabular-nums opacity-80">{t.when}</span> : null}
      <span className="truncate">{t.what}</span>
    </button>
  );
}

/** "+N more": the whole day in a small panel beside the cell. */
function More({ date, list, people, onOpen }: { date: Date; list: CalendarItem[]; people: PersonLite[] | undefined; onOpen: (i: CalendarItem) => void }) {
  const [openPanel, setOpenPanel] = useState(false);
  return (
    <Popover open={openPanel} onOpenChange={setOpenPanel}>
      <PopoverTrigger asChild>
        <button type="button" className="self-start rounded px-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
          +{list.length - PER_DAY} more
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <p className="px-1.5 pt-0.5 pb-2 text-xs font-semibold">{day(date, { weekday: "long", month: "long", day: "numeric" })}</p>
        <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
          {list.map((i) => (
            <li key={i.id}>
              <Chip
                i={i}
                people={people}
                onOpen={() => {
                  setOpenPanel(false);
                  onOpen(i);
                }}
              />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Phones: the month's days that have something, as a list. */
function Agenda({
  days,
  today,
  items,
  loading,
  people,
  now,
  onOpen,
}: {
  days: Date[];
  today: Date;
  items: CalendarItem[];
  loading: boolean;
  people: PersonLite[] | undefined;
  now: Date;
  onOpen: (i: CalendarItem) => void;
}) {
  const shown = days.map((d) => ({ d, list: meetingsOn(items, d) })).filter((x) => x.list.length || sameDay(x.d, today));
  if (loading) return <Skeleton className="h-40 w-full rounded-xl md:hidden" />;
  return (
    <ol className="space-y-3 md:hidden">
      {shown.map(({ d, list }) => (
        <li key={d.toISOString()} className="rounded-xl border bg-column p-2">
          <h3 className={cn("flex items-center gap-1.5 px-1 py-1 text-xs text-muted-foreground", sameDay(d, today) && "font-semibold text-foreground")}>
            {day(d, { weekday: "short", day: "numeric", month: "short" })}
            {sameDay(d, today) ? <span className="rounded-full bg-primary px-1.5 text-3xs font-medium text-primary-foreground">Today</span> : null}
            {!list.length ? <span className="ml-auto font-normal">Nothing planned</span> : null}
          </h3>
          <ul className="space-y-2">
            {list.map((i) => (
              <li key={i.id}>
                <Card i={i} now={now} people={people} onOpen={() => onOpen(i)} />
              </li>
            ))}
          </ul>
        </li>
      ))}
      {!shown.length ? <li className="rounded-xl border border-dashed p-6 text-center text-ui text-muted-foreground">Nothing this month.</li> : null}
    </ol>
  );
}

function Card({ i, now, people, onOpen }: { i: CalendarItem; now: Date; people: PersonLite[] | undefined; onOpen: () => void }) {
  const over = Date.parse(i.ends_at) <= now.getTime();
  const live = !over && Date.parse(i.starts_at) <= now.getTime() && !i.all_day;
  const t = chipText(i, people);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-2.5 text-left shadow-xs transition-colors hover:border-foreground/20",
        i.in_it && i.kind === "meeting" && "border-l-2 border-l-brand",
        i.kind === "out_of_office" && "border-l-2 border-l-warning",
        over && "opacity-60",
      )}
    >
      <span className="text-2xs text-muted-foreground tabular-nums">{i.all_day ? "All day" : `${time(i.starts_at)} – ${time(i.ends_at)}`}</span>
      <span className={cn("line-clamp-2 text-ui leading-snug font-medium", !i.title && "text-muted-foreground")}>{t.what}</span>
      {i.kind === "meeting" ? (
        <span className="flex items-center justify-between gap-2">
          <Faces ids={peopleIn(i)} people={people} max={4} />
          {live ? <span className="shrink-0 text-2xs font-medium text-success">Now</span> : null}
        </span>
      ) : null}
    </button>
  );
}
