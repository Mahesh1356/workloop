"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Braces, Check, ChevronsUpDown, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { priorities } from "@/lib/shared/schemas";
import {
  ACTIONS,
  CONDITION_FIELDS,
  SMART_VALUES,
  TRIGGERS,
  needsValue,
  type ActionSpec,
  type Condition,
  type ConditionGroup,
  type FlowNode,
  type PersonRef,
  type TriggerSpec,
} from "@/lib/shared/automations/graph";

/** What the settings panel can pick from: this project's statuses, people and so on. */
export type Options = {
  statuses: { id: string; name: string; category: string }[];
  types: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  people: { id: string; name: string }[];
  sprints: { id: string; name: string; state: string }[];
  fields: { id: string; name: string; kind: string }[];
  channels: { id: string; name: string }[];
  forms: { id: string; title: string }[];
};

type Opt = { value: string; label: string };
type FieldCond = Extract<Condition, { kind: "field" }>;

// ------------------------------------------------------------------ small controls

function Field({ label, hint, action, children }: { label: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-5 items-center justify-between gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
        {action}
      </div>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A group of settings in the step panel, as its own soft card. */
export function Section({ title, hint, children }: { title?: string; hint?: string; children: ReactNode; first?: boolean }) {
  return (
    <section className="space-y-3.5 rounded-xl border bg-muted/30 p-4">
      {title ? (
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A few options side by side, the chosen one filled in the step colour. */
function Segmented({ value, options, onChange }: { value: string; options: Opt[]; onChange: (v: string) => void }) {
  return (
    <ToggleGroup type="single" variant="outline" value={value} onValueChange={(v) => v && onChange(v)} className="w-full bg-background">
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="h-8 flex-1 text-xs data-[state=on]:wl-tile data-[state=on]:font-medium">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** A short list of choices as cards, the chosen one marked in the step colour. */
function OptionCards({ value, options, onChange }: { value: string | undefined; options: (Opt & { hint?: string })[]; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1.5" role="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2 text-left text-sm transition-colors hover:border-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              on && "border-[color:var(--tint)] bg-[color-mix(in_oklab,var(--tint)_8%,var(--background))]",
            )}
          >
            <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", on && "border-[color:var(--tint)]")}>
              {on ? <span className="size-2 rounded-full" style={{ background: "var(--tint)" }} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block">{o.label}</span>
              {o.hint ? <span className="block text-xs text-muted-foreground">{o.hint}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A wait limit, as a switch that shows an amount in hours or days. Stored in hours. */
function TimeoutPick({ hours, onChange, label = "Add a timeout", hint }: { hours: number | undefined; onChange: (h: number | undefined) => void; label?: string; hint: string }) {
  const [unit, setUnit] = useState<"hours" | "days">(hours && hours % 24 === 0 ? "days" : "hours");
  const on = hours !== undefined;
  const amount = on ? (unit === "days" ? hours / 24 : hours) : "";
  return (
    <div className="space-y-2.5">
      <label className="flex items-center justify-between gap-3">
        <span className="space-y-0.5">
          <span className="block text-sm font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <Switch checked={on} onCheckedChange={(v) => onChange(v ? (unit === "days" ? 72 : 24) : undefined)} />
      </label>
      {on ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">After</span>
          <Input
            type="number"
            min={1}
            className="h-8 w-20"
            value={amount}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (e.target.value && n > 0) onChange(unit === "days" ? n * 24 : n);
            }}
            aria-label="How long"
          />
          <div className="w-40">
            <Segmented value={unit} options={[{ value: "hours", label: "Hours" }, { value: "days", label: "Days" }]} onChange={(u) => { setUnit(u as "hours" | "days"); if (hours) onChange(u === "days" ? Math.max(1, Math.round(hours / 24)) * 24 : hours); }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Choice({ value, options, onChange, placeholder = "Pick…", disabled }: { value: string | undefined; options: Opt[]; onChange: (v: string) => void; placeholder?: string; disabled?: boolean }) {
  return (
    <Select value={value ?? ""} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="h-8 w-full text-ui">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MultiChoice({ value, options, onChange, placeholder = "Any", disabled }: { value: string[]; options: Opt[]; onChange: (v: string[]) => void; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const names = value.map((v) => options.find((o) => o.value === v)?.label ?? "Removed");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <Button variant="outline" size="sm" className="h-auto min-h-8 w-full justify-between gap-2 py-1 text-left font-normal">
          <span className={cn("truncate", !names.length && "text-muted-foreground")}>{names.length ? names.join(", ") : placeholder}</span>
          <ChevronsUpDown className="size-3.5 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="max-h-72 w-64 overflow-y-auto p-1" align="start">
        {options.length ? (
          options.map((o) => {
            const on = value.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-ui hover:bg-accent"
                onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
              >
                <span className={cn("flex size-4 items-center justify-center rounded-sm border", on && "bg-primary text-primary-foreground")}>{on ? <Check className="size-3" /> : null}</span>
                {o.label}
              </button>
            );
          })
        ) : (
          <p className="px-2 py-3 text-xs text-muted-foreground">Nothing to pick in this project yet.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

const SMART_LABEL = new Map<string, string>(SMART_VALUES.map((v) => [v.value, v.label]));
const TOKEN = /\{\{\s*[\w.+-]+\s*\}\}/g;
const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const chipHtml = (token: string) =>
  `<span contenteditable="false" data-token="${escapeHtml(token)}" class="wl-tile mx-px inline-flex items-center rounded-md px-1.5 py-px align-baseline text-xs leading-5 font-medium whitespace-nowrap">${escapeHtml(SMART_LABEL.get(token) ?? token.replace(/[{}]/g, ""))}</span>`;
function toHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out += escapeHtml(text.slice(last, m.index)).replace(/\n/g, "<br>") + chipHtml(m[0]);
    last = m.index! + m[0].length;
  }
  return out + escapeHtml(text.slice(last)).replace(/\n/g, "<br>");
}
function fromDom(el: HTMLElement): string {
  let out = "";
  el.childNodes.forEach((n, i) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? "";
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += n.dataset.token;
      else if (n.tagName === "BR") out += "\n";
      else out += (i > 0 && (n.tagName === "DIV" || n.tagName === "P") ? "\n" : "") + fromDom(n);
    }
  });
  return out.replace(/\u00a0/g, " ");
}

/** A text box where smart values show as small chips (like "Ticket key"), with a picker to insert one where the cursor is. */
function SmartText({ value, onChange, rows = 3, placeholder, label, hint }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; label: string; hint?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const emitted = useRef<string | null>(null);
  const caret = useRef<Range | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (ref.current && value !== emitted.current) {
      ref.current.innerHTML = toHtml(value);
      emitted.current = value;
    }
  }, [value]);
  const emit = () => {
    if (!ref.current) return;
    const v = fromDom(ref.current);
    emitted.current = v;
    onChange(v);
  };
  const remember = () => {
    const sel = window.getSelection();
    if (sel?.rangeCount && ref.current?.contains(sel.anchorNode)) caret.current = sel.getRangeAt(0).cloneRange();
  };
  const insert = (token: string) => {
    const el = ref.current;
    if (!el) return;
    const holder = document.createElement("span");
    holder.innerHTML = chipHtml(token);
    const chip = holder.firstChild as HTMLElement;
    const space = document.createTextNode(" ");
    const r = caret.current && el.contains(caret.current.startContainer) ? caret.current : null;
    if (r) {
      r.deleteContents();
      r.insertNode(space);
      r.insertNode(chip);
    } else {
      if (el.textContent && !/\s$/.test(el.textContent)) el.appendChild(document.createTextNode(" "));
      el.appendChild(chip);
      el.appendChild(space);
    }
    caret.current = null;
    emit();
  };
  const preview = previewText(value);
  return (
    <Field label={label} hint={hint}>
      <div className="overflow-hidden rounded-lg border bg-background shadow-xs transition-[border-color,box-shadow] focus-within:border-primary/60 focus-within:ring-3 focus-within:ring-primary/15">
        <div
          ref={ref}
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder ?? "Write the text"}
          onInput={emit}
          onKeyUp={remember}
          onMouseUp={remember}
          onBlur={remember}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          className="w-full px-3 py-2.5 text-sm leading-7 break-words whitespace-pre-wrap outline-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
          style={{ minHeight: `${rows * 1.75 + 1.25}rem` }}
        />
        <div className="flex items-center justify-between gap-2 border-t bg-muted/40 px-1.5 py-1">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground" onMouseDown={remember}>
                <Braces className="size-3.5" /> Insert value
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 rounded-xl p-0 shadow-xl">
              <Command>
                <CommandInput placeholder="Find a value" />
                <CommandList className="max-h-72">
                  <CommandEmpty>No value matches.</CommandEmpty>
                  <CommandGroup>
                    {SMART_VALUES.map((v) => (
                      <CommandItem
                        key={v.value}
                        value={`${v.label} ${v.hint}`}
                        onSelect={() => {
                          setOpen(false);
                          insert(v.value);
                        }}
                        className="flex-col items-start gap-0 rounded-lg"
                      >
                        <span className="text-sm font-medium">{v.label}</span>
                        <span className="text-xs text-muted-foreground">{v.hint}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <span className="pr-1.5 text-[11px] text-muted-foreground tabular-nums">{value.length} characters</span>
        </div>
      </div>
      {preview && preview !== value ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">Preview:</span> {preview}
        </p>
      ) : null}
    </Field>
  );
}

/** Sample values, so a text with smart values reads as it will be sent. */
const SAMPLE: Record<string, string> = {
  "{{ticket.key}}": "WEB-12",
  "{{ticket.title}}": "Fix checkout on Safari",
  "{{ticket.url}}": "https://workloop.app/WEB-12",
  "{{ticket.status}}": "In progress",
  "{{ticket.priority}}": "High",
  "{{ticket.assignee}}": "Maya Chen",
  "{{ticket.reporter}}": "Ravi Kumar",
  "{{ticket.due}}": "Jan 10",
  "{{project.key}}": "WEB",
  "{{project.name}}": "Website relaunch",
  "{{trigger.user}}": "Lena Park",
  "{{comment.text}}": "Looks good to me",
  "{{sprint.name}}": "Sprint 4",
  "{{approval.note}}": "Looks good",
  "{{approval.by}}": "Maya Chen",
  "{{now}}": "Jan 1",
  "{{flow.name}}": "Approval before Done",
};
function previewText(text: string): string {
  return text.replace(TOKEN, (t) => SAMPLE[t.replace(/\s/g, "")] ?? (SMART_LABEL.get(t) ?? t.replace(/[{}]/g, ""))).replace(/\s+/g, " ").trim();
}

const PERSON_KINDS: Opt[] = [
  { value: "assignee", label: "The assignee" },
  { value: "reporter", label: "The reporter" },
  { value: "lead", label: "The project lead" },
  { value: "trigger_user", label: "Whoever made the change" },
  { value: "approver", label: "The approver (after an approval)" },
];

function PersonPick({ value, onChange, o, cards }: { value: PersonRef | undefined; onChange: (v: PersonRef) => void; o: Options; cards?: boolean }) {
  const key = value ? (value.kind === "user" ? `user:${value.userId}` : value.kind) : undefined;
  if (cards) {
    const isUser = value?.kind === "user";
    return (
      <div className="space-y-2">
        <OptionCards
          value={isUser ? "user" : key}
          onChange={(v) => onChange(v === "user" ? { kind: "user", userId: o.people[0]?.id ?? "" } : ({ kind: v } as PersonRef))}
          options={[...PERSON_KINDS.filter((k) => k.value !== "approver"), { value: "user", label: "A specific person" }]}
        />
        {isUser ? <Choice value={value.userId} options={o.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ kind: "user", userId: v })} placeholder="Pick a person" /> : null}
      </div>
    );
  }
  return (
    <Choice
      value={key}
      onChange={(v) => onChange(v.startsWith("user:") ? { kind: "user", userId: v.slice(5) } : ({ kind: v } as PersonRef))}
      options={[...PERSON_KINDS, ...o.people.map((p) => ({ value: `user:${p.id}`, label: p.name }))]}
    />
  );
}

function PeoplePick({ value, onChange, o }: { value: PersonRef[]; onChange: (v: PersonRef[]) => void; o: Options }) {
  return (
    <div className="space-y-1.5">
      {value.map((p, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div className="flex-1">
            <PersonPick value={p} o={o} onChange={(np) => onChange(value.map((x, j) => (j === i ? np : x)))} />
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove">
            <X />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="xs" onClick={() => onChange([...value, { kind: "assignee" }])}>
        <Plus /> Add person
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ conditions

const OPS_FOR_TYPE: Record<string, Opt[]> = {
  choice: [
    { value: "is", label: "is" },
    { value: "is_not", label: "isn't" },
    { value: "is_empty", label: "is empty" },
    { value: "is_not_empty", label: "isn't empty" },
  ],
  text: [
    { value: "contains", label: "contains" },
    { value: "not_contains", label: "doesn't contain" },
    { value: "is_empty", label: "is empty" },
    { value: "is_not_empty", label: "isn't empty" },
  ],
  number: [
    { value: "is", label: "is" },
    { value: "gt", label: "is more than" },
    { value: "lt", label: "is less than" },
    { value: "is_empty", label: "is empty" },
  ],
  date: [
    { value: "before_days", label: "is before today + days" },
    { value: "after_days", label: "is after today + days" },
    { value: "is_empty", label: "is empty" },
    { value: "is_not_empty", label: "isn't empty" },
  ],
  bool: [{ value: "is", label: "is" }],
};

function fieldKind(field: string, o: Options): string {
  if (field.startsWith("custom:")) {
    const k = o.fields.find((f) => f.id === field.slice(7))?.kind;
    return k === "number" ? "number" : k === "date" ? "date" : k === "checkbox" ? "bool" : "text";
  }
  const t = CONDITION_FIELDS.find((f) => f.value === field)?.type;
  return t === "text" ? "text" : t === "number" ? "number" : t === "date" ? "date" : t === "bool" ? "bool" : "choice";
}

function choicesFor(field: string, o: Options): Opt[] {
  switch (field) {
    case "status":
      return o.statuses.map((s) => ({ value: s.id, label: s.name }));
    case "category":
      return [
        { value: "todo", label: "To do" },
        { value: "in_progress", label: "In progress" },
        { value: "done", label: "Done" },
      ];
    case "priority":
      return priorities.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }));
    case "type":
      return o.types.map((t) => ({ value: t.id, label: t.name }));
    case "assignee":
    case "reporter":
      return o.people.map((p) => ({ value: p.id, label: p.name }));
    case "labels":
      return o.labels.map((l) => ({ value: l.id, label: l.name }));
    case "sprint":
      return o.sprints.map((s) => ({ value: s.id, label: s.name }));
    default:
      return [];
  }
}

function ConditionRow({ c, onChange, onRemove, o, allowChanged }: { c: Condition; onChange: (c: Condition) => void; onRemove: () => void; o: Options; allowChanged: boolean }) {
  const fields: Opt[] = [...CONDITION_FIELDS.map((f) => ({ value: f.value, label: f.label })), ...o.fields.map((f) => ({ value: `custom:${f.id}`, label: f.name }))];
  return (
    <div className="space-y-2 rounded-md border bg-background p-2.5">
      <div className="flex items-center gap-1.5">
        <div className="flex-1">
          <Choice
            value={c.kind}
            onChange={(k) =>
              onChange(
                k === "field"
                  ? { kind: "field", field: "status", op: "is", value: [] }
                  : k === "changed"
                    ? { kind: "changed", field: "status" }
                    : k === "actor"
                      ? { kind: "actor", is: "person" }
                      : { kind: "wql", query: "statusCategory != Done" },
              )
            }
            options={[
              { value: "field", label: "A field" },
              ...(allowChanged ? [{ value: "changed", label: "What changed" }] : []),
              { value: "actor", label: "Who made the change" },
              { value: "wql", label: "Matches a WQL query" },
            ]}
          />
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label="Remove condition">
          <Trash2 />
        </Button>
      </div>
      {c.kind === "field" ? (
        <>
          <Choice value={c.field} options={fields} onChange={(f) => onChange({ ...c, field: f, op: OPS_FOR_TYPE[fieldKind(f, o)][0].value as FieldCond["op"], value: undefined })} />
          <Choice value={c.op} options={OPS_FOR_TYPE[fieldKind(c.field, o)]} onChange={(op) => onChange({ ...c, op: op as typeof c.op })} />
          {needsValue(c.op) ? <ValueInput field={c.field} value={c.value} onChange={(v) => onChange({ ...c, value: v })} o={o} /> : null}
        </>
      ) : c.kind === "changed" ? (
        <>
          <Choice value={c.field} options={fields.filter((f) => !["category", "reporter", "blocked"].includes(f.value))} onChange={(f) => onChange({ kind: "changed", field: f })} />
          {choicesFor(c.field, o).length ? (
            <>
              <Field label="From (optional)">
                <Choice value={typeof c.from === "string" ? c.from : undefined} options={[{ value: "__any", label: "Anything" }, ...choicesFor(c.field, o)]} onChange={(v) => onChange({ ...c, from: v === "__any" ? undefined : v })} />
              </Field>
              <Field label="To (optional)">
                <Choice value={typeof c.to === "string" ? c.to : undefined} options={[{ value: "__any", label: "Anything" }, ...choicesFor(c.field, o)]} onChange={(v) => onChange({ ...c, to: v === "__any" ? undefined : v })} />
              </Field>
            </>
          ) : null}
        </>
      ) : c.kind === "actor" ? (
        <>
          <Choice
            value={`${c.not ? "not:" : ""}${c.is ?? "person"}`}
            onChange={(v) => onChange({ kind: "actor", not: v.startsWith("not:"), is: v.replace("not:", "") as NonNullable<typeof c.is> })}
            options={[
              { value: "person", label: "A person" },
              { value: "not:automation", label: "Not a flow" },
              { value: "automation", label: "A flow" },
              { value: "ai", label: "An AI app" },
              { value: "github", label: "GitHub" },
              { value: "bitbucket", label: "Bitbucket" },
            ]}
          />
          <MultiChoice value={c.userIds ?? []} options={o.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ ...c, userIds: v })} placeholder="Any person" />
        </>
      ) : (
        <Input value={c.query} onChange={(e) => onChange({ ...c, query: e.target.value })} className="h-8 font-mono text-xs" placeholder="priority = High and labels = customer" />
      )}
    </div>
  );
}

function ValueInput({ field, value, onChange, o }: { field: string; value: unknown; onChange: (v: FieldCond["value"]) => void; o: Options }) {
  const kind = fieldKind(field, o);
  const choices = choicesFor(field, o);
  if (choices.length) return <MultiChoice value={Array.isArray(value) ? (value as string[]) : typeof value === "string" ? [value] : []} options={choices} onChange={(v) => onChange(v)} placeholder="Pick one or more" />;
  if (kind === "bool") return <Choice value={String(value ?? "true")} options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]} onChange={(v) => onChange(v === "true")} />;
  if (kind === "number" || kind === "date") return <Input type="number" className="h-8" value={value === undefined || value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
  return <Input className="h-8" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
}

function ConditionsEditor({ value, onChange, o, allowChanged }: { value: ConditionGroup; onChange: (v: ConditionGroup) => void; o: Options; allowChanged: boolean }) {
  return (
    <div className="space-y-2">
      {value.rules.length > 1 ? (
        <Choice
          value={value.match}
          onChange={(m) => onChange({ ...value, match: m as "all" | "any" })}
          options={[
            { value: "all", label: "All of these are true" },
            { value: "any", label: "Any of these is true" },
          ]}
        />
      ) : null}
      {value.rules.map((c, i) => (
        <ConditionRow key={i} c={c} o={o} allowChanged={allowChanged} onChange={(nc) => onChange({ ...value, rules: value.rules.map((x, j) => (j === i ? nc : x)) })} onRemove={() => onChange({ ...value, rules: value.rules.filter((_, j) => j !== i) })} />
      ))}
      <Button variant="outline" size="xs" onClick={() => onChange({ ...value, rules: [...value.rules, { kind: "field", field: "priority", op: "is", value: ["high"] }] })}>
        <Plus /> Add condition
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ per step type

export function NodeSettings({ node, onChange, o, triggerKind, disabled }: { node: FlowNode; onChange: (n: FlowNode) => void; o: Options; triggerKind: string | undefined; disabled?: boolean }) {
  const changedOk = !!triggerKind && ["item.updated", "status.changed", "item.assigned"].includes(triggerKind);
  return (
    <fieldset disabled={disabled} className="space-y-3 p-4">
      {node.type === "trigger" ? (
        <Section title="Starts when" hint="What has to happen for this flow to run.">
          <TriggerSettings t={node.trigger} o={o} onChange={(t) => onChange({ ...node, trigger: t })} />
        </Section>
      ) : null}
      {node.type === "condition" || node.type === "branch" ? (
        <Section title={node.type === "branch" ? "Take the Yes path when" : "Carry on only when"} hint={node.type === "condition" ? "If this isn't true, the flow stops here." : "Anything else takes the No path."}>
          <ConditionsEditor value={node.conditions} o={o} allowChanged={changedOk} onChange={(c) => onChange({ ...node, conditions: c })} />
        </Section>
      ) : null}
      {node.type === "action" ? (
        <Section title="Details">
          <ActionSettings a={node.action} o={o} onChange={(a) => onChange({ ...node, action: a })} />
        </Section>
      ) : null}
      {node.type === "approval" ? (
        <>
          <Section title="Who to ask">
            <PersonPick cards value={node.approval.approver} o={o} onChange={(p) => onChange({ ...node, approval: { ...node.approval, approver: p } })} />
          </Section>
          <Section title="Question" hint="They answer Approve or Reject, with an optional note.">
            <SmartText label="Message" rows={2} value={node.approval.question} onChange={(q) => onChange({ ...node, approval: { ...node.approval, question: q } })} />
          </Section>
          <Section>
            <TimeoutPick hours={node.approval.timeoutHours} hint="Take the Timed out path if nobody answers. Off waits up to 30 days." onChange={(h) => onChange({ ...node, approval: { ...node.approval, timeoutHours: h } })} />
          </Section>
        </>
      ) : null}
      {node.type === "wait" ? (
        <>
          <Section title="Wait">
            <Segmented
              value={node.wait.mode}
              onChange={(m) => onChange({ ...node, wait: m === "duration" ? { mode: "duration", amount: 1, unit: "days" } : { mode: "condition", conditions: { match: "all", rules: [] }, timeoutHours: 72 } })}
              options={[
                { value: "duration", label: "For a while" },
                { value: "condition", label: "Until it matches" },
              ]}
            />
            {node.wait.mode === "duration" ? (
              <Field label="How long">
                <div className="flex gap-2">
                  <Input type="number" min={1} className="h-8 w-24 bg-background" value={node.wait.amount ?? ""} onChange={(e) => onChange({ ...node, wait: { ...node.wait, amount: e.target.value ? Number(e.target.value) : undefined } })} />
                  <div className="flex-1">
                    <Segmented value={node.wait.unit ?? "days"} onChange={(u) => onChange({ ...node, wait: { ...node.wait, unit: u as "minutes" | "hours" | "days" } })} options={[{ value: "minutes", label: "Min" }, { value: "hours", label: "Hours" }, { value: "days", label: "Days" }]} />
                  </div>
                </div>
              </Field>
            ) : (
              <ConditionsEditor value={node.wait.conditions ?? { match: "all", rules: [] }} o={o} allowChanged={false} onChange={(c) => onChange({ ...node, wait: { ...node.wait, conditions: c } })} />
            )}
          </Section>
          {node.wait.mode === "condition" ? (
            <Section>
              <TimeoutPick hours={node.wait.timeoutHours} hint="Take the Timed out path if the ticket never matches." onChange={(h) => onChange({ ...node, wait: { ...node.wait, timeoutHours: h } })} />
            </Section>
          ) : null}
        </>
      ) : null}
      {node.type === "end" ? (
        <Section>
          <p className="text-sm text-muted-foreground">The flow stops here. Nothing after this step runs.</p>
        </Section>
      ) : null}
    </fieldset>
  );
}

const FIELD_OPTS: Opt[] = [
  { value: "title", label: "Title" },
  { value: "description", label: "Description" },
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "assignee", label: "Assignee" },
  { value: "sprint", label: "Sprint" },
  { value: "due_date", label: "Due date" },
  { value: "points", label: "Story points" },
  { value: "labels", label: "Labels" },
  { value: "type", label: "Type" },
  { value: "blocked", label: "Blocked" },
];

function TriggerSettings({ t, o, onChange }: { t: TriggerSpec; o: Options; onChange: (t: TriggerSpec) => void }) {
  const groups = [...new Set(TRIGGERS.map((x) => x.group))];
  return (
    <div className="space-y-4">
      <Field label="Start when" hint={TRIGGERS.find((x) => x.kind === t.kind)?.hint}>
        <Select value={t.kind} onValueChange={(k) => onChange({ kind: k as TriggerSpec["kind"], ...(k === "due.soon" ? { before: { amount: 1, unit: "days" } } : k === "item.stale" ? { days: 5 } : k === "schedule" ? { every: "day", time: "09:00" } : {}) })}>
          <SelectTrigger className="h-8 w-full text-ui">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {groups.map((g) =>
              TRIGGERS.filter((x) => x.group === g).map((x) => (
                <SelectItem key={x.kind} value={x.kind}>
                  {x.label}
                </SelectItem>
              )),
            )}
          </SelectContent>
        </Select>
      </Field>
      {t.kind === "item.updated" ? (
        <Field label="Only these fields">
          <MultiChoice value={t.fields ?? []} options={[...FIELD_OPTS, ...o.fields.map((f) => ({ value: `custom:${f.id}`, label: f.name }))]} onChange={(v) => onChange({ ...t, fields: v as TriggerSpec["fields"] })} placeholder="Any field" />
        </Field>
      ) : null}
      {t.kind === "status.changed" ? (
        <>
          <Field label="To these statuses">
            <MultiChoice value={t.toStatusIds ?? []} options={o.statuses.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => onChange({ ...t, toStatusIds: v })} placeholder="Any status" />
          </Field>
          <Field label="Or to a status group">
            <Choice value={t.toCategory ?? "__any"} onChange={(v) => onChange({ ...t, toCategory: v === "__any" ? undefined : (v as "todo") })} options={[{ value: "__any", label: "Any group" }, ...choicesFor("category", o)]} />
          </Field>
        </>
      ) : null}
      {t.kind === "item.assigned" ? (
        <Field label="Only to these people">
          <MultiChoice value={t.assigneeIds ?? []} options={o.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ ...t, assigneeIds: v })} placeholder="Anyone" />
        </Field>
      ) : null}
      {t.kind === "due.soon" ? (
        <Field label="How long before the due date">
          <div className="flex gap-2">
            <Input type="number" min={1} className="h-8 w-24" value={t.before?.amount ?? 1} onChange={(e) => onChange({ ...t, before: { amount: Math.max(1, Number(e.target.value) || 1), unit: t.before?.unit ?? "days" } })} />
            <div className="flex-1">
              <Choice value={t.before?.unit ?? "days"} onChange={(u) => onChange({ ...t, before: { amount: t.before?.amount ?? 1, unit: u as "days" } })} options={[{ value: "hours", label: "hours" }, { value: "days", label: "days" }]} />
            </div>
          </div>
        </Field>
      ) : null}
      {t.kind === "item.stale" ? (
        <>
          <Field label="Days without a change">
            <Input type="number" min={1} className="h-8" value={t.days ?? 5} onChange={(e) => onChange({ ...t, days: Math.max(1, Number(e.target.value) || 1) })} />
          </Field>
          <Field label="Only in these statuses">
            <MultiChoice value={t.statusIds ?? []} options={o.statuses.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => onChange({ ...t, statusIds: v })} placeholder="Any open status" />
          </Field>
        </>
      ) : null}
      {t.kind === "schedule" ? (
        <>
          <Field label="How often">
            <Choice value={t.every} onChange={(v) => onChange({ ...t, every: v as "day" })} options={[{ value: "hour", label: "Every hour" }, { value: "day", label: "Every day" }, { value: "weekday", label: "Weekdays" }, { value: "week", label: "Every week" }]} />
          </Field>
          {t.every === "week" ? (
            <Field label="Day">
              <Choice value={String(t.weekday ?? 1)} onChange={(v) => onChange({ ...t, weekday: Number(v) })} options={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => ({ value: String(i), label: d }))} />
            </Field>
          ) : null}
          {t.every !== "hour" ? (
            <Field label="Time" hint="In your own time zone.">
              <Input type="time" className="h-8" value={t.time ?? "09:00"} onChange={(e) => onChange({ ...t, time: e.target.value })} />
            </Field>
          ) : null}
          <Field label="For tickets matching (optional WQL)" hint="Empty runs once. With a query, the tickets are listed in {{schedule.list}}.">
            <Input className="h-8 font-mono text-xs" value={t.wql ?? ""} onChange={(e) => onChange({ ...t, wql: e.target.value || undefined })} placeholder="assignee is empty and due <= endOfWeek()" />
          </Field>
          {t.wql ? (
            <label className="flex items-center justify-between gap-2 text-ui">
              One run for each ticket
              <Switch checked={!!t.perTicket} onCheckedChange={(v) => onChange({ ...t, perTicket: v })} />
            </label>
          ) : null}
        </>
      ) : null}
      {t.kind === "form.submitted" ? (
        <Field label="Form">
          <Choice value={t.formId ?? "__any"} onChange={(v) => onChange({ ...t, formId: v === "__any" ? undefined : v })} options={[{ value: "__any", label: "Any form" }, ...o.forms.map((f) => ({ value: f.id, label: f.title }))]} />
        </Field>
      ) : null}
      {t.kind === "pr.activity" ? (
        <Field label="When a pull request is">
          <Choice value={t.prState ?? "any"} onChange={(v) => onChange({ ...t, prState: v as "merged" })} options={[{ value: "any", label: "Anything" }, { value: "opened", label: "Opened" }, { value: "merged", label: "Merged" }, { value: "closed", label: "Closed" }]} />
        </Field>
      ) : null}
      {t.kind === "webhook" ? <p className="text-xs text-muted-foreground">Save the flow to get its address. Other apps POST JSON to it; send &quot;ticket&quot;: &quot;KEY-12&quot; to run it on a ticket.</p> : null}
      {t.kind === "manual" ? <p className="text-xs text-muted-foreground">People run it from a ticket&apos;s More actions menu, under Run automation.</p> : null}
    </div>
  );
}

function defaultAction(kind: ActionSpec["kind"], o: Options): ActionSpec {
  switch (kind) {
    case "set_status":
      return { kind, statusId: o.statuses[0]?.id ?? "" };
    case "assign":
      return { kind, mode: "lead" };
    case "set_priority":
      return { kind, priority: "high" };
    case "set_due_date":
      return { kind, mode: "in_days", days: 3 };
    case "set_field":
      return { kind, field: "points", value: 1 };
    case "add_labels":
    case "remove_labels":
      return { kind, labelIds: o.labels[0] ? [o.labels[0].id] : [] };
    case "comment":
      return { kind, text: "" };
    case "create_item":
      return { kind, title: "Follow up on {{ticket.key}}", asSubtask: true };
    case "move_sprint":
      return { kind, mode: "active" };
    case "move_unfinished":
      return { kind };
    case "add_watchers":
      return { kind, people: [{ kind: "lead" }] };
    case "notify":
      return { kind, people: [{ kind: "assignee" }], message: "{{ticket.key}} {{ticket.title}}" };
    case "post_channel":
      return { kind, channelId: o.channels[0]?.id ?? "", message: "{{ticket.key}} {{ticket.title}}" };
    case "webhook":
      return { kind, url: "https://" };
  }
}
export { defaultAction };

/** The action a Do step runs, picked from a searchable list (shown in the step panel's header). */
export function ActionKindPicker({ a, o, onChange, disabled }: { a: ActionSpec; o: Options; onChange: (a: ActionSpec) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <Button variant="outline" size="sm" className="h-7 gap-1 rounded-full bg-background px-2.5 text-xs font-medium">
          {ACTIONS.find((x) => x.kind === a.kind)?.label ?? a.kind}
          <ChevronsUpDown className="size-3 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 rounded-xl p-0 shadow-xl">
        <Command>
          <CommandInput placeholder="Change the action" />
          <CommandList className="max-h-72">
            <CommandEmpty>No action matches.</CommandEmpty>
            <CommandGroup>
              {ACTIONS.map((x) => (
                <CommandItem
                  key={x.kind}
                  value={x.label}
                  onSelect={() => {
                    setOpen(false);
                    if (x.kind !== a.kind) onChange(defaultAction(x.kind as ActionSpec["kind"], o));
                  }}
                  className="rounded-lg"
                >
                  <Check className={cn("size-3.5", x.kind === a.kind ? "opacity-100" : "opacity-0")} />
                  {x.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function ActionSettings({ a, o, onChange }: { a: ActionSpec; o: Options; onChange: (a: ActionSpec) => void }) {
  return (
    <div className="space-y-4">
      {a.kind === "set_status" ? (
        <Field label="Status">
          <Choice value={a.statusId} options={o.statuses.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => onChange({ ...a, statusId: v })} />
        </Field>
      ) : null}
      {a.kind === "assign" ? (
        <>
          <Field label="Assign to">
            <Choice
              value={a.mode}
              onChange={(m) => onChange({ kind: "assign", mode: m as typeof a.mode })}
              options={[
                { value: "user", label: "A person" },
                { value: "lead", label: "The project lead" },
                { value: "reporter", label: "The reporter" },
                { value: "trigger_user", label: "Whoever made the change" },
                { value: "round_robin", label: "Take turns (round robin)" },
                { value: "unassign", label: "Nobody (unassign)" },
              ]}
            />
          </Field>
          {a.mode === "user" ? <Choice value={a.userId} options={o.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ ...a, userId: v })} /> : null}
          {a.mode === "round_robin" ? <MultiChoice value={a.userIds ?? []} options={o.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ ...a, userIds: v })} placeholder="Pick people" /> : null}
        </>
      ) : null}
      {a.kind === "set_priority" ? (
        <Field label="Priority">
          <Choice value={a.priority} options={choicesFor("priority", o)} onChange={(v) => onChange({ ...a, priority: v as typeof a.priority })} />
        </Field>
      ) : null}
      {a.kind === "set_due_date" ? (
        <>
          <Field label="Due date">
            <Choice value={a.mode} onChange={(m) => onChange({ kind: "set_due_date", mode: m as "date", ...(m === "in_days" ? { days: 3 } : {}) })} options={[{ value: "in_days", label: "Days from the run" }, { value: "date", label: "A date" }, { value: "clear", label: "Remove it" }]} />
          </Field>
          {a.mode === "in_days" ? <Input type="number" className="h-8" value={a.days ?? 0} onChange={(e) => onChange({ ...a, days: Number(e.target.value) || 0 })} /> : null}
          {a.mode === "date" ? <Input type="date" className="h-8" value={a.date ?? ""} onChange={(e) => onChange({ ...a, date: e.target.value })} /> : null}
        </>
      ) : null}
      {a.kind === "set_field" ? (
        <>
          <Field label="Field">
            <Choice
              value={a.field}
              onChange={(f) => onChange({ ...a, field: f as typeof a.field, value: null })}
              options={[{ value: "title", label: "Title" }, { value: "points", label: "Story points" }, { value: "hours", label: "Hours estimate" }, { value: "blocked", label: "Blocked" }, { value: "start_date", label: "Start date" }, ...o.fields.map((f) => ({ value: `custom:${f.id}`, label: f.name }))]}
            />
          </Field>
          <Field label="Value" hint="Smart values work in text fields.">
            {a.field === "blocked" ? (
              <Choice value={String(a.value ?? "true")} options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]} onChange={(v) => onChange({ ...a, value: v === "true" })} />
            ) : (
              <Input className="h-8" value={a.value === null || a.value === undefined ? "" : String(a.value)} onChange={(e) => onChange({ ...a, value: e.target.value })} />
            )}
          </Field>
        </>
      ) : null}
      {a.kind === "add_labels" || a.kind === "remove_labels" ? (
        <Field label="Labels">
          <MultiChoice value={a.labelIds} options={o.labels.map((l) => ({ value: l.id, label: l.name }))} onChange={(v) => onChange({ ...a, labelIds: v })} placeholder="Pick labels" />
        </Field>
      ) : null}
      {a.kind === "comment" ? (
        <SmartText label="Comment" value={a.text} onChange={(v) => onChange({ ...a, text: v })} placeholder="Shown as written by Workloop" />
      ) : null}
      {a.kind === "create_item" ? (
        <>
          <Field label="Title">
            <Input className="h-8" value={a.title} onChange={(e) => onChange({ ...a, title: e.target.value })} />
          </Field>
          <label className="flex items-center justify-between gap-2 text-ui">
            As a sub-task of the ticket
            <Switch checked={!!a.asSubtask} onCheckedChange={(v) => onChange({ ...a, asSubtask: v })} />
          </label>
          <Field label="Type">
            <Choice value={a.typeId ?? "__first"} options={[{ value: "__first", label: "The first type" }, ...o.types.map((t) => ({ value: t.id, label: t.name }))]} onChange={(v) => onChange({ ...a, typeId: v === "__first" ? undefined : v })} />
          </Field>
          <Field label="Assign to (optional)">
            <PersonPick value={a.assignee} o={o} onChange={(p) => onChange({ ...a, assignee: p })} />
          </Field>
          <SmartText label="Description (optional)" value={a.description ?? ""} onChange={(v) => onChange({ ...a, description: v || undefined })} />
        </>
      ) : null}
      {a.kind === "move_sprint" ? (
        <>
          <Field label="Move to">
            <Choice value={a.mode} onChange={(m) => onChange({ kind: "move_sprint", mode: m as "active" })} options={[{ value: "active", label: "The running sprint" }, { value: "next", label: "The next planned sprint" }, { value: "backlog", label: "The backlog" }, { value: "sprint", label: "A sprint" }]} />
          </Field>
          {a.mode === "sprint" ? <Choice value={a.sprintId} options={o.sprints.filter((s) => s.state !== "closed").map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => onChange({ ...a, sprintId: v })} /> : null}
        </>
      ) : null}
      {a.kind === "add_watchers" ? (
        <Field label="Watchers">
          <PeoplePick value={a.people} o={o} onChange={(v) => onChange({ ...a, people: v })} />
        </Field>
      ) : null}
      {a.kind === "notify" ? (
        <>
          <Field label="Who">
            <PeoplePick value={a.people} o={o} onChange={(v) => onChange({ ...a, people: v })} />
          </Field>
          <SmartText label="Message" value={a.message} onChange={(v) => onChange({ ...a, message: v })} />
          <label className="flex items-center justify-between gap-2 text-ui">
            Also by email
            <Switch checked={!!a.email} onCheckedChange={(v) => onChange({ ...a, email: v })} />
          </label>
        </>
      ) : null}
      {a.kind === "post_channel" ? (
        <>
          <Field label="Channel" hint={o.channels.length ? undefined : "Add a Slack, Teams, Discord or Google Chat channel in Integrations first."}>
            <Choice value={a.channelId} options={o.channels.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => onChange({ ...a, channelId: v })} />
          </Field>
          <SmartText label="Message" value={a.message} onChange={(v) => onChange({ ...a, message: v })} />
        </>
      ) : null}
      {a.kind === "webhook" ? (
        <>
          <Field label="Address" hint="A public https address. Workloop waits up to 10 seconds.">
            <Input className="h-8" value={a.url} onChange={(e) => onChange({ ...a, url: e.target.value })} />
          </Field>
          <SmartText label="JSON body (optional)" hint="Empty sends the ticket, the project and what started the flow." rows={5} value={a.body ?? ""} onChange={(v) => onChange({ ...a, body: v || undefined })} placeholder={'{"text": "{{ticket.key}} is done"}'} />
        </>
      ) : null}
      {a.kind === "move_unfinished" ? <p className="text-xs text-muted-foreground">Unfinished tickets in the completed sprint move to the next planned sprint, or to the backlog if there is none.</p> : null}
    </div>
  );
}
