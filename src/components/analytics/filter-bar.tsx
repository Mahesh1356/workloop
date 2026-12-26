"use client";

import { useMemo, useState } from "react";
import { Bookmark, CalendarRange, Check, ChevronDown, ListFilter, Plus, Trash2, X } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { UserAvatar } from "@/components/common/user-avatar";
import { PendingButton } from "@/components/common/pending-button";
import { useIsMobile } from "@/hooks/use-mobile";
import { dateToPlain, plainToDate } from "@/components/planning/utils";
import { formatPlainDate } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import {
  DATE_PRESETS, FILTER_FIELDS, FILTER_OPS, rangeLabel,
  type AnalyticsFilter, type Condition, type DatePreset, type DateRangeFilter, type FilterField, type FilterOp,
} from "@/lib/shared/analytics-filter";
import { useAnalyticsOptions, useDeleteFilter, useSavedFilters, useSaveFilter, type AnalyticsOptions } from "./hooks";

type Choice = { value: string; label: string; hint?: string; avatar?: { display_name: string; avatar_path: string | null }; color?: string };

const CATEGORY_LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };
const PRIORITIES = ["urgent", "high", "medium", "low", "none"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (d: string) => formatPlainDate(d, { month: "short", day: "numeric", year: "numeric" });

/** The values a field can take, from what the viewer can see. */
export function choicesFor(field: FilterField, o: AnalyticsOptions | undefined, fieldId?: string): Choice[] {
  if (!o) return [];
  switch (field) {
    case "project": return o.projects.map((p) => ({ value: p.id, label: p.name, hint: p.key }));
    case "team": return o.teams.map((t) => ({ value: t.id, label: t.name }));
    case "assignee":
    case "reporter":
      return [
        { value: "me", label: "Me" },
        { value: "none", label: field === "assignee" ? "Unassigned" : "No reporter" },
        ...o.people.map((p) => ({ value: p.user_id, label: p.display_name, avatar: p })),
      ];
    case "type": return o.types.map((t) => ({ value: t.toLowerCase(), label: t }));
    case "status": return o.statuses.map((s) => ({ value: s.name.toLowerCase(), label: s.name, hint: CATEGORY_LABEL[s.category] }));
    case "status_category": return Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label }));
    case "priority": return PRIORITIES.map((p) => ({ value: p, label: p === "none" ? "No priority" : cap(p) }));
    case "label": return o.labels.map((l) => ({ value: l.name.toLowerCase(), label: l.name, color: l.color }));
    case "sprint":
      return [{ value: "active", label: "Active sprint" }, { value: "none", label: "No sprint" },
        ...o.sprints.map((s) => ({ value: s.id, label: s.name, hint: `${s.project_key} · ${s.state === "closed" ? "completed" : s.state}` }))];
    case "milestone":
      return [{ value: "none", label: "No milestone" }, ...o.milestones.map((m) => ({ value: m.id, label: m.name, hint: m.project_key }))];
    case "field": {
      const f = o.fields.find((x) => x.id === fieldId);
      if (!f) return [];
      if (f.kind === "checkbox") return [{ value: "true", label: "Ticked" }, { value: "false", label: "Not ticked" }];
      if (Array.isArray(f.options)) {
        return (f.options as { id?: string; label?: string; color?: string }[])
          .filter((x) => x?.id && x?.label)
          .map((x) => ({ value: x.id!.toLowerCase(), label: x.label!, color: x.color }));
      }
      return [];
    }
  }
}

export function fieldLabel(c: Pick<Condition, "field" | "field_id">, o?: AnalyticsOptions) {
  if (c.field === "field") return o?.fields.find((f) => f.id === c.field_id)?.name ?? "Custom field";
  return FILTER_FIELDS.find((f) => f.key === c.field)!.label;
}

/** "Status is Done, In review", "Assignee is empty". */
export function conditionText(c: Condition, o?: AnalyticsOptions) {
  const op = FILTER_OPS.find((x) => x.value === c.op)!.label;
  if (c.op === "empty" || c.op === "not_empty") return `${fieldLabel(c, o)} ${op}`;
  const choices = choicesFor(c.field, o, c.field_id);
  const names = c.values.map((v) => choices.find((x) => x.value === v.toLowerCase())?.label ?? v);
  const shown = names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ");
  return `${fieldLabel(c, o)} ${op} ${shown}`;
}

// ---------------------------------------------------------------- date range

export function DateRangeControl({ value, onChange, className }: { value: DateRangeFilter; onChange: (r: DateRangeFilter) => void; className?: string }) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const selected: DateRange | undefined = draft ?? (value.preset === "custom" && value.from ? { from: plainToDate(value.from), to: plainToDate(value.to) } : undefined);
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setDraft(undefined); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn("gap-1.5 font-normal", className)} aria-label="Date range">
          <CalendarRange className="size-3.5 text-muted-foreground" />
          <span className="truncate">{rangeLabel(value, fmt)}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-auto flex-col gap-0 p-0 sm:flex-row">
        <div className="flex flex-row flex-wrap gap-1 border-b p-2 sm:w-40 sm:flex-col sm:flex-nowrap sm:border-r sm:border-b-0" role="listbox" aria-label="Quick ranges">
          {DATE_PRESETS.filter((p) => p.value !== "custom").map((p) => (
            <Button
              key={p.value}
              variant={value.preset === p.value ? "secondary" : "ghost"}
              size="sm"
              role="option"
              aria-selected={value.preset === p.value}
              className="h-7 justify-start px-2 text-xs font-normal"
              onClick={() => { onChange({ preset: p.value as DatePreset }); setOpen(false); }}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <div className="p-2">
          <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">Custom dates</p>
          <Calendar
            mode="range"
            numberOfMonths={mobile ? 1 : 2}
            selected={selected}
            defaultMonth={selected?.from}
            disabled={{ after: new Date() }}
            onSelect={(r) => {
              setDraft(r);
              if (r?.from && r?.to && r.from.getTime() !== r.to.getTime()) {
                onChange({ preset: "custom", from: dateToPlain(r.from), to: dateToPlain(r.to) });
                setDraft(undefined);
                setOpen(false);
              }
            }}
          />
          <p className="px-1 text-[11px] text-muted-foreground">Pick a start date, then an end date.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- one condition

function ValuePicker({ field, fieldId, values, onChange, options }: { field: FilterField; fieldId?: string; values: string[]; onChange: (v: string[]) => void; options?: AnalyticsOptions }) {
  const choices = choicesFor(field, options, fieldId);
  const [typed, setTyped] = useState("");
  const freeText = field === "field" && choices.length === 0;
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  return (
    <Command className="rounded-md border" shouldFilter={!freeText}>
      <CommandInput placeholder={freeText ? "Type a value and press Enter" : "Search…"} value={typed} onValueChange={setTyped}
        onKeyDown={(e) => { if (freeText && e.key === "Enter" && typed.trim()) { e.preventDefault(); toggle(typed.trim().toLowerCase()); setTyped(""); } }} />
      <CommandList className="max-h-56">
        {!freeText ? <CommandEmpty>Nothing matches.</CommandEmpty> : null}
        <CommandGroup>
          {(freeText ? values.map((v) => ({ value: v, label: v } as Choice)) : choices).map((c) => (
            <CommandItem key={c.value} value={`${c.label} ${c.hint ?? ""} ${c.value}`} onSelect={() => toggle(c.value)}>
              <span className={cn("flex size-4 items-center justify-center rounded-sm border", values.includes(c.value) ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                {values.includes(c.value) ? <Check className="size-3" /> : null}
              </span>
              {c.avatar ? <UserAvatar user={c.avatar} size="xs" /> : null}
              {c.color ? <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} /> : null}
              <span className="truncate">{c.label}</span>
              {c.hint ? <span className="ml-auto truncate text-xs text-muted-foreground">{c.hint}</span> : null}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

function ConditionEditor({ initial, options, onDone, onCancel }: { initial: Condition; options?: AnalyticsOptions; onDone: (c: Condition) => void; onCancel: () => void }) {
  const [c, setC] = useState<Condition>(initial);
  const needsValues = c.op === "is" || c.op === "is_not";
  const ready = !needsValues || c.values.length > 0;
  return (
    <div className="flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 p-1">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{fieldLabel(c, options)}</span>
        <Select value={c.op} onValueChange={(v) => setC({ ...c, op: v as FilterOp, values: v === "empty" || v === "not_empty" ? [] : c.values })}>
          <SelectTrigger size="sm" className="w-32" aria-label="Condition"><SelectValue /></SelectTrigger>
          <SelectContent>{FILTER_OPS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {needsValues ? <ValuePicker field={c.field} fieldId={c.field_id} values={c.values} onChange={(values) => setC({ ...c, values })} options={options} /> : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" disabled={!ready} onClick={() => onDone(c)}>Apply</Button>
      </div>
    </div>
  );
}

function ConditionChip({ cond, options, onChange, onRemove }: { cond: Condition; options?: AnalyticsOptions; onChange: (c: Condition) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="inline-flex h-8 max-w-full items-center rounded-md border bg-background text-xs shadow-xs">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="h-full min-w-0 truncate rounded-l-md px-2.5 hover:bg-accent" aria-label={`Edit filter: ${conditionText(cond, options)}`}>
            {conditionText(cond, options)}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2">
          <ConditionEditor initial={cond} options={options} onCancel={() => setOpen(false)} onDone={(c) => { onChange(c); setOpen(false); }} />
        </PopoverContent>
      </Popover>
      <button type="button" className="flex h-full items-center rounded-r-md border-l px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Remove filter: ${conditionText(cond, options)}`} onClick={onRemove}>
        <X className="size-3.5" />
      </button>
    </span>
  );
}

function AddFilter({ options, onAdd, compact }: { options?: AnalyticsOptions; onAdd: (c: Condition) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Condition | null>(null);
  const close = () => { setOpen(false); setDraft(null); };
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 border-dashed font-normal">
          <Plus className="size-3.5" /> {compact ? "Filter" : "Add filter"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        {draft ? (
          <ConditionEditor initial={draft} options={options} onCancel={close} onDone={(c) => { onAdd(c); close(); }} />
        ) : (
          <Command className="w-60">
            <CommandInput placeholder="Filter by…" />
            <CommandList className="max-h-72">
              <CommandEmpty>No field matches.</CommandEmpty>
              <CommandGroup heading="Fields">
                {FILTER_FIELDS.filter((f) => f.key !== "field").map((f) => (
                  <CommandItem key={f.key} value={f.label} onSelect={() => setDraft({ field: f.key, op: "is", values: [] })}>{f.label}</CommandItem>
                ))}
              </CommandGroup>
              {options?.fields.length ? (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Custom fields">
                    {options.fields.map((f) => (
                      <CommandItem key={f.id} value={`${f.name} ${f.project_key}`} onSelect={() => setDraft({ field: "field", field_id: f.id, op: "is", values: [] })}>
                        <span className="truncate">{f.name}</span><span className="ml-auto text-xs text-muted-foreground">{f.project_key}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              ) : null}
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- saved filters

function SavedFilters({ value, onApply }: { value: AnalyticsFilter; onApply: (f: AnalyticsFilter) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const saved = useSavedFilters(open);
  const save = useSaveFilter();
  const remove = useDeleteFilter();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1.5 font-normal text-muted-foreground"><Bookmark className="size-3.5" /> Saved</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">Saved filters</p>
        {saved.isPending ? <p className="px-1 py-2 text-xs text-muted-foreground">Loading…</p> : !saved.data?.length ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">Nothing saved yet. Name this filter below to use it again.</p>
        ) : (
          <ul className="max-h-60 overflow-y-auto">
            {saved.data.map((f) => (
              <li key={f.id} className="group flex items-center gap-1">
                <button type="button" className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => { onApply(f.filter); setOpen(false); }}>{f.name}</button>
                <PendingButton variant="ghost" size="icon-xs" className="text-muted-foreground md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" aria-label={`Delete saved filter ${f.name}`} pending={remove.isPending && remove.variables === f.id} onClick={() => remove.mutate(f.id)}>
                  <Trash2 />
                </PendingButton>
              </li>
            ))}
          </ul>
        )}
        <form className="mt-2 flex gap-1.5 border-t pt-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate({ name: name.trim(), filter: value }, { onSuccess: () => setName("") }); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this filter" className="h-8 text-sm" maxLength={80} aria-label="Name for this filter" />
          <PendingButton type="submit" size="sm" pending={save.isPending} disabled={!name.trim()}>Save</PendingButton>
        </form>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- the bar

/** Date range plus conditions on any field. Used by the dashboard and each widget. */
export function FilterBar({ value, onChange, showRange = true, showSaved = true, className }: {
  value: AnalyticsFilter; onChange: (f: AnalyticsFilter) => void; showRange?: boolean; showSaved?: boolean; className?: string;
}) {
  const options = useAnalyticsOptions();
  const where = value.where;
  const set = (w: Condition[]) => onChange({ ...value, where: w });
  const count = where.length;
  const clear = useMemo(() => () => onChange({ ...value, where: [] }), [onChange, value]);
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="Filters">
      <ListFilter className="size-4 text-muted-foreground" aria-hidden />
      {where.map((c, i) => (
        <ConditionChip key={`${c.field}-${c.field_id ?? ""}-${i}`} cond={c} options={options.data}
          onChange={(n) => set(where.map((x, j) => (j === i ? n : x)))} onRemove={() => set(where.filter((_, j) => j !== i))} />
      ))}
      <AddFilter options={options.data} onAdd={(c) => set([...where, c])} compact={count > 0} />
      {count > 0 ? <Button variant="ghost" size="sm" className="font-normal text-muted-foreground" onClick={clear}>Clear</Button> : null}
      <span className="flex-1" />
      {showSaved ? <SavedFilters value={value} onApply={onChange} /> : null}
      {showRange ? <DateRangeControl value={value.range} onChange={(range) => onChange({ ...value, range })} /> : null}
    </div>
  );
}
