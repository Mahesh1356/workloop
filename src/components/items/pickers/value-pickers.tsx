"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, Check, Flag, Milestone as MilestoneIcon, X, Zap, Clock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { ItemKey } from "@/components/common/chips";
import { formatPlainDate, isOverdue, todayUtc, addDays } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { useItems } from "../hooks";
import type { ItemRow, ProjectMeta } from "../types";
import { Picker, PropButton } from "./picker";
import type { Common } from "./picker";

export const HOURS = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40];
export const hoursLabel = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;

/** Hours estimate, used by Workload when counting by hours. */
export function HoursPicker({ value, onChange, ...c }: Common & { value: number | null | undefined; onChange: (n: number | null) => void }) {
  const opts = value != null && !HOURS.includes(Number(value)) ? [...HOURS, Number(value)].sort((a, b) => a - b) : HOURS;
  return (
    <Picker
      placeholder="Hours…"
      value={value != null ? String(Number(value)) : null}
      align={c.align}
      disabled={c.disabled}
      clearable="No hours estimate"
      onChange={(v) => onChange(v == null ? null : Number(v))}
      options={opts.map((n) => ({ value: String(n), label: hoursLabel(n), icon: <Clock className="size-4 text-muted-foreground" /> }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title="Hours estimate"
          icon={<Clock className="size-4 text-muted-foreground" />}
          label={value != null ? (c.variant === "cell" || c.variant === "chip" ? `${Number(value)}h` : hoursLabel(Number(value))) : c.variant === "cell" ? "–" : "Hours"}
          muted={value == null}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ sprint / milestone */

export function SprintPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string | null) => void }) {
  const cur = meta?.sprints.find((s) => s.id === value);
  const options = (meta?.sprints ?? [])
    .filter((s) => s.state !== "closed" || s.id === value)
    .map((s) => ({ value: s.id, label: s.name, hint: s.state === "active" ? "Active" : s.state === "closed" ? "Closed" : undefined, icon: <Zap className={cn("size-4", s.state === "active" ? "text-(--tone-yellow)" : "text-muted-foreground")} /> }));
  return (
    <Picker
      placeholder="Move to sprint…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      clearable="Backlog (no sprint)"
      onChange={(v) => onChange((v as string | null) ?? null)}
      options={options}
      trigger={<PropButton variant={c.variant} pending={c.pending} className={c.className} title="Sprint" icon={<Zap className="size-4 text-muted-foreground" />} label={cur?.name ?? (c.variant === "chip" ? "Sprint" : "No sprint")} muted={!cur} />}
    />
  );
}

export function MilestonePicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string | null) => void }) {
  const cur = meta?.milestones.find((s) => s.id === value);
  return (
    <Picker
      placeholder="Milestone…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      clearable="No milestone"
      onChange={(v) => onChange((v as string | null) ?? null)}
      options={(meta?.milestones ?? [])
        .filter((m) => m.state === "open" || m.id === value)
        .map((m) => ({ value: m.id, label: m.name, hint: m.target_date ? formatPlainDate(m.target_date) : undefined, icon: <MilestoneIcon className="size-4 text-muted-foreground" /> }))}
      trigger={
        <PropButton variant={c.variant} pending={c.pending} className={c.className} title="Milestone" icon={<MilestoneIcon className="size-4 text-muted-foreground" />} label={cur?.name ?? (c.variant === "chip" ? "Milestone" : "No milestone")} muted={!cur} />
      }
    />
  );
}

/* ------------------------------------------------------------------ dates */

export function toDate(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, day ?? 1);
}
export function fromDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function DatePicker({
  value,
  onChange,
  label = "Due date",
  done = false,
  icon,
  ...c
}: Common & { value: string | null | undefined; onChange: (d: string | null) => void; label?: string; done?: boolean; icon?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const overdue = label.toLowerCase().includes("due") && isOverdue(value ?? null, done);
  const today = todayUtc();
  const quick = [
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "In a week", value: addDays(today, 7) },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={c.disabled}>
        <PropButton
          variant={c.variant} pending={c.pending}
          className={cn(c.className, overdue && "text-destructive")}
          title={label}
          icon={icon ?? <CalendarDays className={cn("size-4", overdue ? "text-destructive" : "text-muted-foreground")} />}
          label={value ? formatPlainDate(value, { month: "short", day: "numeric", year: value.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" }) : c.variant === "cell" ? "–" : label}
          muted={!value}
        />
      </PopoverTrigger>
      <PopoverContent align={c.align ?? "start"} className="w-auto p-0" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap gap-1 border-b p-2">
          {quick.map((q) => (
            <Button
              key={q.label}
              size="xs"
              variant="outline"
              onClick={() => {
                onChange(q.value);
                setOpen(false);
              }}
            >
              {q.label}
            </Button>
          ))}
          {value ? (
            <Button
              size="xs"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>
        <Calendar
          mode="single"
          selected={value ? toDate(value) : undefined}
          defaultMonth={value ? toDate(value) : undefined}
          onSelect={(d) => {
            onChange(d ? fromDate(d) : null);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ parent */

export function ParentPicker({
  projectKey,
  value,
  onChange,
  excludeId,
  current,
  ...c
}: Common & { projectKey: string; value: string | null | undefined; onChange: (id: string | null) => void; excludeId?: string; current?: { key: string; title: string } | null }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { data, isFetching } = useItems(projectKey, { q: q || undefined, limit: 20, sort: "updated" }, { enabled: open });
  const options = (data?.items ?? []).filter((i) => i.id !== excludeId && i.parent_id !== excludeId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={c.disabled}>
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title="Parent"
          icon={<Flag className="size-4 text-muted-foreground" />}
          label={current ? <span><span className="text-muted-foreground">{current.key}</span> {current.title}</span> : "No parent"}
          muted={!current}
        />
      </PopoverTrigger>
      <PopoverContent align={c.align ?? "start"} className="w-80 p-0" onClick={(e) => e.stopPropagation()}>
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search tickets…" value={q} onValueChange={setQ} className="h-9" />
          <CommandList className="max-h-72">
            {!isFetching && !options.length ? <div className="py-4 text-center text-sm text-muted-foreground">No tickets found</div> : null}
            {value ? (
              <CommandGroup>
                <CommandItem
                  value="__none__"
                  onSelect={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  <X /> <span className="text-muted-foreground">Remove parent</span>
                </CommandItem>
              </CommandGroup>
            ) : null}
            <CommandGroup>
              {options.map((i: ItemRow) => (
                <CommandItem
                  key={i.id}
                  value={i.id}
                  onSelect={() => {
                    onChange(i.id);
                    setOpen(false);
                  }}
                >
                  <ItemKey className="w-14">{i.key}</ItemKey>
                  <span className="truncate">{i.title}</span>
                  {i.id === value ? <Check className="ml-auto size-4" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
