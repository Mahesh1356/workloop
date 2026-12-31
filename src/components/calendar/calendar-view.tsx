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
import { Skeleton } from "@/components/ui/skeleton";
import { useMe, usePeople } from "@/lib/client/hooks";
import { errorText } from "@/lib/client/action-toast";
import type { PersonLite } from "@/lib/client/types";
import { PROVIDER_NAME, meetingsNow, meetingsOn, peopleIn, plusDays, weekStart, type Meeting, type MeetingProvider } from "@/lib/shared/meetings";
import { cn } from "@/lib/utils";
import { AccountsDialog } from "./accounts-dialog";
import { useCalendarState, useMeetings } from "./hooks";
import { MeetingDialog } from "./meeting-dialog";
import { ScheduleDialog } from "./schedule-dialog";

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(undefined, o);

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
        {ids.slice(0, max).map((id) => <UserAvatar key={id} user={personName(people, id)} size="xs" className="ring-2 ring-card" />)}
      </span>
      {ids.length > max ? <span aria-hidden className="ml-1 text-2xs text-muted-foreground">+{ids.length - max}</span> : null}
    </span>
  );
}

/** /calendar: this week's meetings, who is in them, and a button to schedule one (WL-57, WL-58). */
export function CalendarView() {
  useCrumbs([{ label: "Calendar" }]);
  const now = useNow();
  const [monday, setMonday] = useState(() => weekStart(new Date()));
  const [only, setOnly] = useState<string[]>([]);
  const [scheduling, setScheduling] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const { data: me } = useMe();
  const { data: people } = usePeople();
  const state = useCalendarState();
  const week = useMeetings(monday, plusDays(monday, 7));
  const thisWeek = weekStart(now);
  const current = useMeetings(thisWeek, plusDays(thisWeek, 7));

  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openId = params.get("meeting");
  const openMeeting = (id: string | null) => router.replace(id ? `${pathname}?meeting=${id}` : pathname, { scroll: false });

  // Back from Google or Microsoft: say how it went, then clean the address.
  const connected = params.get("connected");
  const problem = params.get("connect_error");
  useEffect(() => {
    if (!connected && !problem) return;
    if (problem) toast.error("Couldn't connect the account", { id: "calendar-connect", description: problem.slice(0, 300) });
    else if (connected && connected in PROVIDER_NAME) toast.success(`${PROVIDER_NAME[connected as MeetingProvider]} is connected`, { id: "calendar-connect", description: "You can schedule meetings now." });
    router.replace(pathname, { scroll: false });
  }, [connected, problem, router, pathname]);

  const keep = useMemo(() => {
    const want = new Set(only);
    return (m: Meeting) => !want.size || peopleIn(m).some((id) => want.has(id));
  }, [only]);
  const meetings = useMemo(() => (week.data ?? []).filter(keep), [week.data, keep]);
  const live = meetingsNow(current.data ?? [], now);
  const members = (people ?? []).filter((p) => p.workspace_role !== "guest");
  const days = Array.from({ length: 7 }, (_, i) => plusDays(monday, i));
  const isThisWeek = monday.getTime() === thisWeek.getTime();
  const ready = (state.data ?? []).some((p) => p.available && p.connected && !p.connected.expired);
  const last = days[6]!;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Calendar"
        description="Meetings your team scheduled in Workloop, and who is in them."
        icon={<PageIcon icon={CalendarDays} />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAccounts(true)}><Link2 /> Accounts</Button>
            <Button size="sm" disabled={!state.data} onClick={() => (ready ? setScheduling(true) : setAccounts(true))}><Plus /> New meeting</Button>
          </>
        }
      />
      <PageBody className="space-y-6">
        {live.length ? (
          <section aria-label="In a meeting now" className="rounded-xl border bg-card p-4 shadow-xs">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><span aria-hidden className="size-2 rounded-full bg-success" /> In a meeting now</h2>
            <ul className="flex flex-wrap gap-2">
              {live.map((m) => (
                <li key={m.id} className="max-w-full">
                  <button type="button" onClick={() => openMeeting(m.id)} className="flex max-w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-ui transition-colors hover:bg-accent/50">
                    <Faces ids={peopleIn(m)} people={people} />
                    <span className="truncate font-medium">{m.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">until {time(m.ends_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" aria-label="Previous week" onClick={() => setMonday(plusDays(monday, -7))}><ChevronLeft /></Button>
            <Button variant="outline" size="icon-sm" aria-label="Next week" onClick={() => setMonday(plusDays(monday, 7))}><ChevronRight /></Button>
          </div>
          <Button variant="outline" size="sm" disabled={isThisWeek} onClick={() => setMonday(thisWeek)}>This week</Button>
          <h2 className="text-sm font-semibold" aria-live="polite">{day(monday, { month: "short", day: "numeric" })} – {day(last, { month: "short", day: "numeric", year: "numeric" })}</h2>
          <div className="ml-auto flex items-center gap-1">
            <Picker
              multiple
              align="end"
              placeholder="Show meetings of…"
              value={only}
              onChange={(v) => setOnly(v as string[])}
              options={members.map((p) => ({ value: p.user_id, label: p.user_id === me?.user.user_id ? `${p.display_name} (you)` : p.display_name, keywords: [p.email], icon: <UserAvatar user={p} size="xs" /> }))}
              trigger={<PropButton variant="chip" className="h-8" icon={<UsersRound />} label={only.length === 1 ? (personName(people, only[0])?.display_name ?? "1 person") : only.length ? `${only.length} people` : "Everyone"} />}
            />
            {only.length ? <Button variant="ghost" size="sm" onClick={() => setOnly([])}>Clear</Button> : null}
          </div>
        </div>

        {week.error && !week.data ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-ui">
            <TriangleAlert className="size-5 text-muted-foreground" />
            <p>Couldn&apos;t load meetings. {errorText(week.error, "")}</p>
            <Button variant="outline" size="sm" onClick={() => week.refetch()}>Try again</Button>
          </div>
        ) : (
          <ol className={cn("grid gap-3 lg:grid-cols-7 lg:gap-2", week.isPlaceholderData && "opacity-60")} aria-busy={week.isFetching || undefined}>
            {days.map((d) => {
              const today = d.toDateString() === now.toDateString();
              const list = meetingsOn(meetings, d);
              return (
                <li key={d.toISOString()} className={cn("min-w-0 rounded-xl border bg-column p-2 lg:min-h-64", !list.length && "max-lg:py-1")}>
                  <h3 className={cn("flex items-center gap-1.5 px-1 py-1 text-xs text-muted-foreground", today && "font-semibold text-foreground")}>
                    {day(d, { weekday: "short", day: "numeric" })}
                    {today ? <span className="rounded-full bg-primary px-1.5 text-3xs font-medium text-primary-foreground">Today</span> : null}
                    {!list.length && !week.isLoading ? <span className="ml-auto font-normal lg:hidden">No meetings</span> : null}
                  </h3>
                  {week.isLoading ? <Skeleton className="mt-1 h-20 w-full rounded-lg" /> : (
                    <ul className="space-y-2">
                      {list.map((m) => <li key={m.id}><MeetingCard m={m} now={now} people={people} onOpen={() => openMeeting(m.id)} /></li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </PageBody>

      <MeetingDialog id={openId} onClose={() => openMeeting(null)} />
      <AccountsDialog open={accounts} onOpenChange={setAccounts} />
      <ScheduleDialog open={scheduling} onOpenChange={setScheduling} onReconnect={() => { setScheduling(false); setAccounts(true); }} />
    </div>
  );
}

function MeetingCard({ m, now, people, onOpen }: { m: Meeting; now: Date; people: PersonLite[] | undefined; onOpen: () => void }) {
  const over = new Date(m.ends_at) <= now;
  const live = !over && new Date(m.starts_at) <= now;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn("flex w-full min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-2.5 text-left shadow-xs transition-colors hover:border-foreground/20", m.in_it && "border-l-2 border-l-brand", over && "opacity-60")}
    >
      <span className="text-2xs text-muted-foreground tabular-nums">{time(m.starts_at)} – {time(m.ends_at)}</span>
      <span className="line-clamp-2 text-ui leading-snug font-medium">{m.title}</span>
      <span className="flex items-center justify-between gap-2">
        <Faces ids={peopleIn(m)} people={people} max={4} />
        {live ? <span className="shrink-0 text-2xs font-medium text-success">Now</span> : null}
      </span>
    </button>
  );
}
