"use client";

import { useState, type ReactNode } from "react";
import { Clock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/common/user-avatar";
import { useMe, usePeople } from "@/lib/client/hooks";
import { formatMinutes, parseDuration, timeSummary } from "@/lib/shared/duration";
import { TONE_COLOR } from "@/lib/shared/progress-tone";
import { cn } from "@/lib/utils";
import { useDeleteWorklog, useSaveWorklog, useWorklogs, type Worklog } from "./hooks";

const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

type Props = { itemId: string; itemKey: string; estimateHours: number | null; canLog: boolean; isProjectAdmin: boolean };

/** WL-24: Time tracking in the ticket panel: logged vs the hours estimate, Log time, and all logs. */
export function TimeTrackingBlock({ itemId, itemKey, estimateHours, canLog, isProjectAdmin }: Props) {
  const { data, isPending } = useWorklogs(itemId);
  const [open, setOpen] = useState(false);
  const s = timeSummary(data?.total_minutes ?? 0, estimateHours);
  const count = data?.items.length ?? 0;

  return (
    <section className="mt-3 border-t pt-3" aria-label="Time tracking" data-testid="time-tracking">
      <div className="flex items-center justify-between px-2 pb-1.5">
        <h3 className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Time tracking</h3>
        {count ? (
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setOpen(true)}>
            {count} log{count === 1 ? "" : "s"}
          </button>
        ) : null}
      </div>
      {isPending ? (
        <div className="space-y-1.5 px-2 py-1"><Skeleton className="h-2 w-full" /><Skeleton className="h-4 w-40" /></div>
      ) : (
        <div className="space-y-2 px-2">
          <TimeBar spent={s.spent} pct={s.pct} over={s.over} />
          <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums" data-testid="time-summary">
            <span><span className="font-medium text-foreground">{formatMinutes(s.spent)}</span> logged</span>
            {s.estimate ? (
              s.over ? <span className="text-destructive">{formatMinutes(s.over)} over</span> : <span>{formatMinutes(s.left ?? 0)} left</span>
            ) : null}
            <span>{s.estimate ? `of ${formatMinutes(s.estimate)} estimate` : "No hours estimate"}</span>
          </p>
          {canLog ? <LogTimeButton itemId={itemId} /> : null}
        </div>
      )}
      <WorklogsSheet open={open} onOpenChange={setOpen} itemId={itemId} itemKey={itemKey} canLog={canLog} isProjectAdmin={isProjectAdmin} />
    </section>
  );
}

function TimeBar({ spent, pct, over }: { spent: number; pct: number | null; over: number }) {
  // No estimate: a plain bar that only shows something was logged.
  const width = pct ?? (spent ? 100 : 0);
  // Blue while there's room, yellow near the estimate (80%+), red once over it.
  const color = over ? TONE_COLOR.red : pct == null ? "var(--muted-foreground)" : pct >= 80 ? TONE_COLOR.yellow : TONE_COLOR.blue;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Time logged against the estimate" aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width]", pct == null && "opacity-40")} style={{ width: `${width}%`, background: color }} />
    </div>
  );
}

function LogTimeButton({ itemId }: { itemId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="w-full" data-testid="log-time"><Plus /> Log time</Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <WorklogForm itemId={itemId} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** Log time, or change a log (pass `log`). */
function WorklogForm({ itemId, log, onDone }: { itemId: string; log?: Worklog; onDone: () => void }) {
  const save = useSaveWorklog(itemId);
  const [text, setText] = useState(log ? formatMinutes(log.minutes) : "");
  const [day, setDay] = useState(log?.spent_on ?? localDay());
  const [note, setNote] = useState(log?.note ?? "");
  const minutes = parseDuration(text);
  const bad = text.trim() !== "" && minutes == null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!minutes) return;
    save.mutate(
      { id: log?.id, version: log?.version, minutes, spent_on: day, note: note.trim() || null },
      { onSuccess: () => { toast.success(log ? "Time log updated" : `Logged ${formatMinutes(minutes)}`); onDone(); }, onError: (err) => toast.error(err.message) },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={log ? "Change time log" : "Log time"}>
      <div className="space-y-1.5">
        <Label htmlFor="wl-spent">Time spent</Label>
        <Input id="wl-spent" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="2h 30m" aria-invalid={bad} />
        <p className={cn("text-xs", bad ? "text-destructive" : "text-muted-foreground")}>
          {bad ? "Use w, d, h and m, like 1d 2h or 45m." : minutes ? `${formatMinutes(minutes)} · a day is 8h, a week 5d` : "Like 1w 2d 3h 30m. A plain number is hours."}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="wl-day">Date</Label>
        <Input id="wl-day" type="date" value={day} max={localDay()} onChange={(e) => setDay(e.target.value || localDay())} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="wl-note">What you did <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id="wl-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>Cancel</Button>
        <Button type="submit" size="sm" disabled={!minutes || save.isPending}>{save.isPending ? "Saving…" : log ? "Save" : "Log time"}</Button>
      </div>
    </form>
  );
}

function WorklogsSheet({ open, onOpenChange, itemId, itemKey, canLog, isProjectAdmin }: { open: boolean; onOpenChange: (o: boolean) => void; itemId: string; itemKey: string; canLog: boolean; isProjectAdmin: boolean }) {
  const { data } = useWorklogs(itemId);
  const { data: me } = useMe();
  const { data: people } = usePeople();
  const remove = useDeleteWorklog(itemId);
  const [editing, setEditing] = useState<string | null>(null);
  const mine = (l: Worklog) => l.user_id === me?.user.user_id;
  const byDay = new Map<string, Worklog[]>();
  for (const l of data?.items ?? []) byDay.set(l.spent_on, [...(byDay.get(l.spent_on) ?? []), l]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-4 md:px-5">
          <SheetTitle className="flex items-center gap-2"><Clock className="size-4" /> Time tracking</SheetTitle>
          <SheetDescription>Time logged on {itemKey}: {formatMinutes(data?.total_minutes ?? 0)} in all.</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 p-4 md:p-5">
          {data?.by_person.length ? (
            <Block title="By person">
              {data.by_person.map((p) => {
                const who = people?.find((x) => x.user_id === p.user_id);
                return (
                  <div key={p.user_id} className="flex items-center gap-2 py-1 text-sm">
                    {who ? <UserAvatar user={who} size="xs" /> : null}
                    <span className="min-w-0 flex-1 truncate">{who?.display_name ?? "Someone"}</span>
                    <span className="text-muted-foreground tabular-nums">{formatMinutes(p.minutes)}</span>
                  </div>
                );
              })}
            </Block>
          ) : null}
          {[...byDay].map(([day, logs]) => (
            <Block key={day} title={`${dayLabel(day)} · ${formatMinutes(logs.reduce((n, l) => n + l.minutes, 0))}`}>
              {logs.map((l) =>
                editing === l.id ? (
                  <div key={l.id} className="rounded-lg border p-3"><WorklogForm itemId={itemId} log={l} onDone={() => setEditing(null)} /></div>
                ) : (
                  <div key={l.id} className="group flex items-start gap-2 py-1.5" data-testid="worklog">
                    {l.user ? <UserAvatar user={l.user} size="xs" className="mt-0.5" /> : null}
                    <div className="min-w-0 flex-1 text-sm">
                      <p><span className="font-medium">{l.user?.display_name ?? "Someone"}</span> <span className="text-muted-foreground">logged</span> <span className="font-medium tabular-nums">{formatMinutes(l.minutes)}</span></p>
                      {l.note ? <p className="text-xs whitespace-pre-wrap text-muted-foreground">{l.note}</p> : null}
                    </div>
                    {(canLog && mine(l)) || isProjectAdmin ? (
                      <div className="flex opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                        <Button variant="ghost" size="icon-sm" aria-label="Change this time log" onClick={() => setEditing(l.id)}><Pencil /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Remove this time log" disabled={remove.isPending}
                          onClick={() => remove.mutate(l.id, { onSuccess: () => toast.success("Time log removed"), onError: (e) => toast.error(e.message) })}>
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ),
              )}
            </Block>
          ))}
          {!data?.items.length ? <p className="text-sm text-muted-foreground">No time logged yet.</p> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h4>
      <div className="divide-y">{children}</div>
    </div>
  );
}
