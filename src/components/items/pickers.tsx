"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, CircleDashed, Flag, Hash, Milestone as MilestoneIcon, Plus, Tag, Timer, UserRound, X, Zap, Clock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { PRIORITY_META, PriorityIcon, StatusIcon, TypeIcon, usePriorityName } from "@/components/common/item-meta";
import { useProjectPriorities } from "@/components/common/priorities";
import { UserAvatar } from "@/components/common/user-avatar";
import { ItemKey, LabelChipList, type LabelLike } from "@/components/common/chips";
import { usePeople } from "@/lib/client/hooks";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import type { PersonLite } from "@/lib/client/types";
import { formatPlainDate, isOverdue, todayUtc, addDays } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { useCreateLabel, useItems } from "./hooks";
import type { ItemRow, Priority, ProjectMeta } from "./types";

/* ------------------------------------------------------------------ generic picker */

export type PickerOption = { value: string; label: string; icon?: ReactNode; keywords?: string[]; hint?: ReactNode; group?: string };

type PickerProps = {
  options: PickerOption[];
  value: string | null | string[];
  onChange: (v: string | null | string[]) => void;
  trigger: ReactNode;
  placeholder?: string;
  multiple?: boolean;
  /** Offer "None" (single) */
  clearable?: string | false;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  footer?: (search: string, close: () => void) => ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
};

/** Popover + searchable list used by every ticket property. */
export function Picker({ options, value, onChange, trigger, placeholder = "Search…", multiple, clearable, disabled, align = "start", footer, className, open: openProp, onOpenChange }: PickerProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  const [search, setSearch] = useState("");
  const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
  const groups = useMemo(() => {
    const m = new Map<string, PickerOption[]>();
    for (const o of options) {
      const g = o.group ?? "";
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(o);
    }
    return [...m.entries()];
  }, [options]);

  const pick = (v: string) => {
    if (multiple) {
      const next = new Set(selected);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      onChange([...next]);
    } else {
      onChange(v);
      setOpen(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setSearch("");
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align={align} className={cn("w-64 p-0", className)} onClick={(e) => e.stopPropagation()}>
        <Command loop>
          <CommandInput placeholder={placeholder} value={search} onValueChange={setSearch} className="h-9" />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-4 text-center text-sm text-muted-foreground">Nothing found</CommandEmpty>
            {clearable && !multiple ? (
              <CommandGroup>
                <CommandItem
                  value="__none__"
                  keywords={[clearable]}
                  onSelect={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  <X className="text-muted-foreground" />
                  <span className="text-muted-foreground">{clearable}</span>
                  {selected.size === 0 ? <Check className="ml-auto size-4" /> : null}
                </CommandItem>
              </CommandGroup>
            ) : null}
            {groups.map(([g, opts], gi) => (
              <CommandGroup key={g || gi} heading={g || undefined}>
                {opts.map((o) => (
                  <CommandItem key={o.value} value={`${o.label} ${o.value}`} keywords={o.keywords} onSelect={() => pick(o.value)}>
                    {o.icon}
                    <span className="truncate">{o.label}</span>
                    {o.hint ? <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{o.hint}</span> : null}
                    {selected.has(o.value) ? <Check className={cn("size-4 shrink-0", o.hint ? "ml-1" : "ml-auto")} /> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {footer ? (
              <>
                <CommandSeparator />
                {footer(search, () => setOpen(false))}
              </>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ triggers */

export type TriggerVariant = "property" | "chip" | "icon" | "cell";

/** Button look for a property: full row (panel), chip (create dialog), icon or table cell. */
export function PropButton({
  variant = "property",
  icon,
  label,
  muted,
  className,
  title,
  pending,
  trailing,
  ...rest
}: { variant?: TriggerVariant; icon?: ReactNode; label?: ReactNode; muted?: boolean; title?: string; pending?: boolean; trailing?: ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      title={title}
      {...rest}
      {...pendingProps(pending)}
      className={cn(
        "inline-flex min-w-0 items-center gap-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-70 [&_svg]:shrink-0",
        variant === "property" && "h-8 w-full rounded-md px-2 hover:bg-accent disabled:hover:bg-transparent",
        variant === "chip" && "h-7 rounded-md border bg-card px-2 text-xs shadow-xs hover:bg-accent [&_svg:not([class*='size-'])]:size-3.5",
        variant === "icon" && "size-7 justify-center rounded-md hover:bg-accent",
        variant === "cell" && "h-7 w-full rounded-md px-1.5 text-ui hover:bg-accent",
        variant === "cell" && muted && "[&>svg]:opacity-70",
        pendingClass(pending),
        className,
      )}
    >
      {icon}
      {variant !== "icon" && label !== undefined ? <span className={cn("truncate", muted && "text-muted-foreground")}>{label}</span> : null}
      {!pending ? trailing : null}
      <PendingDot show={pending && variant !== "icon"} className="ml-auto" />
    </button>
  );
}

type Common = { variant?: TriggerVariant; disabled?: boolean; className?: string; align?: "start" | "center" | "end"; /** Saving a change to this property: show a small spinner. */ pending?: boolean };

/* ------------------------------------------------------------------ status */

export function StatusPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string) => void }) {
  const cur = meta?.statuses.find((s) => s.id === value);
  const editableCell = c.variant === "cell" && !c.disabled;
  return (
    <Picker
      placeholder="Change status…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => v && onChange(v as string)}
      options={(meta?.statuses ?? []).map((s) => ({ value: s.id, label: s.name, icon: <StatusIcon category={s.category} color={s.color} /> }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title={cur?.name ?? "Status"}
          aria-label={editableCell ? `Change status: ${cur?.name ?? "No status"}` : undefined}
          icon={cur ? <StatusIcon category={cur.category} color={cur.color} /> : <CircleDashed className="size-4 text-muted-foreground" />}
          label={cur?.name ?? "Status"}
          trailing={editableCell ? <ChevronDown aria-hidden="true" className="ml-auto size-3.5 text-muted-foreground" /> : null}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ priority */

const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low", "none"];

/** What a priority choice changes: always the level, and the project's own priority when known. */
export type PriorityChoice = { priority: Priority; priority_id?: string };

/**
 * Pick a priority. With `projectId` it offers that project's own priorities (Project
 * settings › Priorities); without it (tickets from several projects) the five standard levels.
 */
export function PriorityPicker({
  value,
  priorityId,
  projectId,
  onChange,
  ...c
}: Common & { value: Priority | null | undefined; priorityId?: string | null; projectId?: string | null; onChange: (v: PriorityChoice) => void }) {
  const p = value ?? "none";
  const own = useProjectPriorities(projectId);
  const name = usePriorityName(p, priorityId);
  const useOwn = !!own?.length;
  const current = useOwn ? (priorityId ?? own.find((o) => o.level === p)?.id ?? "") : p;
  return (
    <Picker
      placeholder="Set priority…"
      value={current}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => {
        if (!v) return;
        if (useOwn) {
          const o = own.find((x) => x.id === v);
          if (o) onChange({ priority: o.level, priority_id: o.id });
        } else onChange({ priority: v as Priority });
      }}
      options={
        useOwn
          ? own.map((o) => ({ value: o.id, label: o.name, icon: <PriorityIcon priority={o.level} id={o.id} /> }))
          : PRIORITY_ORDER.map((k) => ({ value: k, label: PRIORITY_META[k].label, icon: <PriorityIcon priority={k} /> }))
      }
      trigger={
        <PropButton variant={c.variant} pending={c.pending} className={c.className} title={name} icon={<PriorityIcon priority={p} id={priorityId} />} label={name} muted={p === "none"} />
      }
    />
  );
}

/* ------------------------------------------------------------------ assignee */

export function personName(people: PersonLite[] | undefined, id: string | null | undefined) {
  if (!id) return null;
  return people?.find((p) => p.user_id === id) ?? null;
}

export function AssigneePicker({ value, onChange, label = "Assignee", ariaLabel, ...c }: Common & { value: string | null | undefined; onChange: (id: string | null) => void; label?: string; ariaLabel?: string }) {
  const { data: people } = usePeople();
  const cur = personName(people, value);
  return (
    <Picker
      placeholder="Assign to…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      clearable="No assignee"
      onChange={(v) => onChange((v as string | null) ?? null)}
      options={(people ?? []).map((p) => ({
        value: p.user_id,
        label: p.display_name,
        keywords: [p.email],
        icon: <UserAvatar user={p} size="xs" />,
      }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          aria-label={ariaLabel}
          title={cur?.display_name ?? `No ${label.toLowerCase()}`}
          icon={cur ? <UserAvatar user={cur} size="xs" /> : <UserRound className="size-4 text-muted-foreground" />}
          label={cur?.display_name ?? (c.variant === "chip" ? label : "Unassigned")}
          muted={!cur}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ type */

export function TypePicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string) => void }) {
  const cur = meta?.types.find((t) => t.id === value);
  return (
    <Picker
      placeholder="Change type…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => v && onChange(v as string)}
      options={(meta?.types ?? []).filter((t) => !t.hidden || t.id === value).map((t) => ({ value: t.id, label: t.name, icon: <TypeIcon icon={t.icon} color={t.color} /> }))}
      trigger={<PropButton variant={c.variant} pending={c.pending} className={c.className} title={cur?.name ?? "Type"} icon={<TypeIcon icon={cur?.icon} color={cur?.color} />} label={cur?.name ?? "Type"} />}
    />
  );
}

/* ------------------------------------------------------------------ labels */

export function LabelDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: color }} aria-hidden />;
}

export function LabelChips({ meta, ids, max = 3, className }: { meta: ProjectMeta | undefined; ids: string[]; max?: number; className?: string }) {
  const labels = ids.map((id) => meta?.labels.find((l) => l.id === id)).filter(Boolean) as LabelLike[];
  return <LabelChipList labels={labels} max={max} className={className} />;
}

export function LabelsPicker({ meta, value, onChange, projectKey, ...c }: Common & { meta: ProjectMeta | undefined; value: string[]; onChange: (ids: string[]) => void; projectKey: string }) {
  const createLabel = useCreateLabel(projectKey);
  const canCreate = meta?.project.my_role === "admin" || meta?.project.my_role === "member";
  return (
    <Picker
      multiple
      placeholder="Labels…"
      value={value}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => onChange(v as string[])}
      options={(meta?.labels ?? []).map((l) => ({ value: l.id, label: l.name, icon: <LabelDot color={l.color} className="mx-1" /> }))}
      footer={(search, close) =>
        canCreate && search.trim() && !meta?.labels.some((l) => l.name.toLowerCase() === search.trim().toLowerCase()) ? (
          <CommandGroup forceMount>
            <CommandItem
              forceMount
              value={`__create__${search}`}
              onSelect={async () => {
                const r = await createLabel.mutateAsync(search.trim());
                onChange([...value, r.label.id]);
                close();
              }}
            >
              <Plus />
              Create label “{search.trim()}”
            </CommandItem>
          </CommandGroup>
        ) : null
      }
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={cn(c.className, value.length && c.variant === "property" && "h-auto min-h-8 py-1")}
          title="Labels"
          icon={value.length && c.variant !== "chip" ? undefined : c.variant === "cell" ? undefined : <Tag className="size-4 text-muted-foreground" />}
          label={value.length ? <LabelChips meta={meta} ids={value} max={c.variant === "property" ? 6 : 2} className="flex-wrap" /> : c.variant === "cell" ? <span className="text-muted-foreground/60" aria-label="No labels">—</span> : "Labels"}
          muted={!value.length}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ points */

export function PointsPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: number | null | undefined; onChange: (n: number | null) => void }) {
  const scale = meta?.project.point_scale?.length ? meta.project.point_scale : [1, 2, 3, 5, 8, 13];
  return (
    <Picker
      placeholder="Estimate…"
      value={value != null ? String(value) : null}
      align={c.align}
      disabled={c.disabled}
      clearable="No estimate"
      onChange={(v) => onChange(v == null ? null : Number(v))}
      options={scale.map((n) => ({ value: String(n), label: `${n} ${n === 1 ? "point" : "points"}`, icon: <Hash className="size-4 text-muted-foreground" /> }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title="Estimate"
          icon={<Timer className="size-4 text-muted-foreground" />}
          label={value != null ? (c.variant === "cell" || c.variant === "chip" ? `${value}` : `${value} ${value === 1 ? "point" : "points"}`) : c.variant === "cell" ? "–" : "Estimate"}
          muted={value == null}
        />
      }
    />
  );
}

const HOURS = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40];
const hoursLabel = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;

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

function toDate(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, day ?? 1);
}
function fromDate(d: Date) {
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
