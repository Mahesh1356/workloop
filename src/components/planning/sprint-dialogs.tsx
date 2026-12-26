"use client";

import { useState, type FormEvent } from "react";
import { CalendarRange, CheckCircle2, CircleDashed, Play } from "lucide-react";
import { toast } from "sonner";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/common/pending-button";
import { useIsMobile } from "@/hooks/use-mobile";
import { addDays, formatPlainDate } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { progressColor } from "@/lib/shared/progress-tone";
import { errorText, useCompleteSprint, useCreateSprint, useSprints, useStartSprint, useUpdateSprint } from "./hooks";
import type { SprintRow, SprintWithTotals } from "./types";
import { dateToPlain, dayDiff, localToday, pct, plainToDate, sprintDay, sprintRange } from "./utils";

export type PlainRange = { from: string | null; to: string | null };

/** Date range picker on plain dates (YYYY-MM-DD), never shifted across time zones. */
export function DateRangeField({ value, onChange, id }: { value: PlainRange; onChange: (r: PlainRange) => void; id?: string }) {
  const mobile = useIsMobile();
  const selected: DateRange | undefined = value.from ? { from: plainToDate(value.from), to: plainToDate(value.to) } : undefined;
  const label =
    value.from && value.to
      ? `${formatPlainDate(value.from, { month: "short", day: "numeric", year: "numeric" })} – ${formatPlainDate(value.to, { month: "short", day: "numeric", year: "numeric" })}`
      : value.from
        ? `${formatPlainDate(value.from, { month: "short", day: "numeric", year: "numeric" })} – pick an end`
        : "Pick dates";
  const days = value.from && value.to ? dayDiff(value.from, value.to) + 1 : null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className={cn("w-full justify-start gap-2 font-normal", !value.from && "text-muted-foreground")}>
          <CalendarRange className="size-4 text-muted-foreground" />
          <span className="truncate">{label}</span>
          {days ? <span className="ml-auto text-xs text-muted-foreground">{days} days</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={mobile ? 1 : 2}
          selected={selected}
          defaultMonth={selected?.from}
          onSelect={(r) => onChange({ from: r?.from ? dateToPlain(r.from) : null, to: r?.to ? dateToPlain(r.to) : null })}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Create or edit a sprint: name, goal, dates, capacity. */
export function SprintFormDialog({
  projectKey,
  sprint,
  sprintDays = 14,
  open,
  onOpenChange,
}: {
  projectKey: string;
  sprint?: SprintRow | null;
  sprintDays?: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <SprintForm key={sprint?.id ?? "new"} projectKey={projectKey} sprint={sprint} sprintDays={sprintDays} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function SprintForm({ projectKey, sprint, sprintDays, onDone }: { projectKey: string; sprint?: SprintRow | null; sprintDays: number; onDone: () => void }) {
  const create = useCreateSprint(projectKey);
  const update = useUpdateSprint(projectKey);
  const [name, setName] = useState(sprint?.name ?? "");
  const [goal, setGoal] = useState(sprint?.goal ?? "");
  const [range, setRange] = useState<PlainRange>({ from: sprintDay(sprint?.start_at), to: sprintDay(sprint?.end_at) });
  const [capacity, setCapacity] = useState(sprint?.capacity_points != null ? String(sprint.capacity_points) : "");
  const busy = create.isPending || update.isPending;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cap = capacity.trim() === "" ? null : Number(capacity);
    if (cap !== null && (!Number.isInteger(cap) || cap < 0)) return toast.error("Capacity must be a whole number of points");
    if (range.from && !range.to) return toast.error("Pick an end date");
    try {
      if (sprint) {
        await update.mutateAsync({
          id: sprint.id,
          version: sprint.version,
          name: name.trim() || sprint.name,
          goal: goal.trim() || null,
          start_date: range.from,
          end_date: range.to,
          capacity_points: cap,
        });
        toast.success("Sprint saved");
      } else {
        const s = await create.mutateAsync({
          ...(name.trim() ? { name: name.trim() } : {}),
          ...(goal.trim() ? { goal: goal.trim() } : {}),
          ...(range.from && range.to ? { start_date: range.from, end_date: range.to } : {}),
          capacity_points: cap,
        });
        toast.success(`${s.name} created`);
      }
      onDone();
    } catch (err) {
      toast.error(sprint ? "Couldn't save the sprint" : "Couldn't create the sprint", { description: errorText(err) });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{sprint ? "Edit sprint" : "New sprint"}</DialogTitle>
        <DialogDescription>
          {sprint ? "Change the name, goal, dates or capacity." : `Leave fields empty for a ${sprintDays}-day sprint starting next week, named automatically.`}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="sprint-name">Name</Label>
        <Input id="sprint-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={sprint ? undefined : `${projectKey} Sprint N`} maxLength={120} autoFocus />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="sprint-goal">Goal</Label>
        <Textarea id="sprint-goal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What should this sprint achieve?" maxLength={2000} className="min-h-16" />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div className="grid gap-2">
          <Label htmlFor="sprint-dates">Dates</Label>
          <DateRangeField id="sprint-dates" value={range} onChange={setRange} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sprint-cap">Capacity</Label>
          <div className="relative">
            <Input id="sprint-cap" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/[^0-9]/g, ""))} placeholder="—" className="pr-9" />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">pts</span>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? <ButtonSpinner /> : null}{sprint ? "Save" : "Create sprint"}</Button>
      </DialogFooter>
    </form>
  );
}

/** Start a planned sprint: confirm dates, see scope vs capacity. */
export function StartSprintDialog({
  projectKey,
  sprint,
  sprintDays = 14,
  open,
  onOpenChange,
}: {
  projectKey: string;
  sprint: SprintWithTotals;
  sprintDays?: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <StartForm projectKey={projectKey} sprint={sprint} sprintDays={sprintDays} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function StartForm({ projectKey, sprint, sprintDays, onDone }: { projectKey: string; sprint: SprintWithTotals; sprintDays: number; onDone: () => void }) {
  const start = useStartSprint(projectKey);
  const today = localToday();
  const plannedFrom = sprintDay(sprint.start_at);
  const plannedTo = sprintDay(sprint.end_at);
  const length = plannedFrom && plannedTo ? dayDiff(plannedFrom, plannedTo) : sprintDays - 1;
  // Starting early or late keeps the planned length from today.
  const initial: PlainRange = plannedFrom === today && plannedTo ? { from: plannedFrom, to: plannedTo } : { from: today, to: addDays(today, length) };
  const [range, setRange] = useState<PlainRange>(initial);
  const cap = sprint.capacity_points;
  const over = cap != null && sprint.points_total > cap;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!range.from || !range.to) return toast.error("Pick the sprint dates");
    try {
      await start.mutateAsync({ id: sprint.id, start_date: range.from, end_date: range.to });
      toast.success(`${sprint.name} started`, { description: "The board now shows this sprint." });
      onDone();
    } catch (err) {
      toast.error("Couldn't start the sprint", { description: errorText(err) });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Start {sprint.name}</DialogTitle>
        <DialogDescription>{sprint.goal || "Confirm the dates. Tickets in this sprint move to the board."}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-center">
        <Stat label="Tickets" value={sprint.count} />
        <Stat label="Points" value={sprint.points_total} />
        <Stat label="Capacity" value={cap ?? "—"} tone={over ? "bad" : undefined} />
      </div>
      {over ? <p className="-mt-2 text-xs text-amber-700 dark:text-amber-400">This sprint has {sprint.points_total - cap!} more points than its capacity.</p> : null}
      {sprint.count === 0 ? <p className="-mt-2 text-xs text-muted-foreground">This sprint has no tickets yet. You can still start it and add tickets later.</p> : null}
      <div className="grid gap-2">
        <Label htmlFor="start-dates">Dates</Label>
        <DateRangeField id="start-dates" value={range} onChange={setRange} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={start.isPending}>{start.isPending ? <ButtonSpinner /> : <Play className="size-4" />}Start sprint</Button>
      </DialogFooter>
    </form>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "bad" }) {
  return (
    <div>
      <div className={cn("text-lg font-semibold tabular-nums", tone === "bad" && "text-amber-700 dark:text-amber-400")}>{value}</div>
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
    </div>
  );
}

/** Complete the running sprint and choose where unfinished tickets go. */
export function CompleteSprintDialog({
  projectKey,
  sprint,
  open,
  onOpenChange,
}: {
  projectKey: string;
  sprint: SprintWithTotals;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <CompleteForm projectKey={projectKey} sprint={sprint} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CompleteForm({ projectKey, sprint, onDone }: { projectKey: string; sprint: SprintWithTotals; onDone: () => void }) {
  const sprints = useSprints(projectKey);
  const complete = useCompleteSprint(projectKey);
  const planned = (sprints.data?.sprints ?? []).filter((s) => s.state === "planned");
  const [choice, setChoice] = useState<string | null>(null);
  const target = choice ?? (planned[0]?.id ?? "new");
  const unfinished = sprint.count - sprint.done_count;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await complete.mutateAsync({ id: sprint.id, target: target === "backlog" ? null : target });
      const where = target === "backlog" ? "the backlog" : (r.target_sprint?.name ?? "the next sprint");
      toast.success(`${sprint.name} completed`, {
        description: r.moved ? `${r.done} done · ${r.moved} unfinished moved to ${where}` : `All ${r.done} tickets done. Nice work!`,
      });
      onDone();
    } catch (err) {
      toast.error("Couldn't complete the sprint", { description: errorText(err) });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Complete {sprint.name}</DialogTitle>
        <DialogDescription>{sprintRange(sprint)}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="size-4 text-status-done" />{sprint.done_count} done</span>
          <span className="inline-flex items-center gap-2 text-muted-foreground"><CircleDashed className="size-4" />{unfinished} unfinished</span>
        </div>
        <Progress value={pct(sprint.done_count, sprint.count)} className="h-1.5" color={progressColor(pct(sprint.done_count, sprint.count))} />
        <div className="text-xs text-muted-foreground tabular-nums">{sprint.points_done} of {sprint.points_total} points completed</div>
      </div>
      {unfinished > 0 ? (
        <div className="grid gap-2">
          <Label>Move {unfinished} unfinished ticket{unfinished === 1 ? "" : "s"} to</Label>
          <RadioGroup value={target} onValueChange={setChoice} className="gap-1.5">
            {planned.map((s) => (
              <Choice key={s.id} value={s.id} label={s.name} hint={`${sprintRange(s)} · ${s.count} tickets`} />
            ))}
            <Choice value="new" label="A new sprint" hint="Creates the next sprint right after this one" />
            <Choice value="backlog" label="Backlog" hint="Re-plan them later" />
          </RadioGroup>
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={complete.isPending || sprints.isLoading}>{complete.isPending ? <ButtonSpinner /> : <CheckCircle2 className="size-4" />}Complete sprint</Button>
      </DialogFooter>
    </form>
  );
}

function Choice({ value, label, hint }: { value: string; label: string; hint: string }) {
  const id = `target-${value}`;
  return (
    <Label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-md border p-2.5 font-normal transition-colors hover:bg-accent has-[[data-state=checked]]:border-primary/50 has-[[data-state=checked]]:bg-primary/[0.04]">
      <RadioGroupItem id={id} value={value} className="mt-0.5" />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </Label>
  );
}
