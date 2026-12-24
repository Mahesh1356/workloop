"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlignLeft, ArrowDown, ArrowUp, CalendarDays, CheckSquare, ChevronDown, Copy, ListChecks, Paperclip, Plus, Star, Trash2, Type, X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiClientError } from "@/lib/client/api";
import { errorReason } from "@/lib/client/action-toast";
import { FIELD_LABEL, FIELD_TYPES, emptyField, formFields, newFieldId, type FieldType, type FormField } from "@/lib/shared/forms";
import { cn } from "@/lib/utils";
import { useSaveForm } from "./hooks";
import type { Form } from "./types";

export const FIELD_ICON: Record<FieldType, LucideIcon> = {
  short_text: Type,
  long_text: AlignLeft,
  dropdown: ChevronDown,
  checkbox: CheckSquare,
  date: CalendarDays,
  file: Paperclip,
  rating: Star,
};

type Draft = { title: string; description: string; fields: FormField[] };
const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/** Questions tab: edit the title, description and questions. Saves by itself a moment after each change. */
export function FormBuilder({ form }: { form: Form }) {
  const save = useSaveForm(form.id);
  const server: Draft = { title: form.title, description: form.description, fields: form.fields };
  const [draft, setDraft] = useState<Draft>(server);
  const [status, setStatus] = useState<"saved" | "saving" | "invalid" | "error">("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const formRef = useRef(form);
  formRef.current = form;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const savingRef = useRef(false);

  const check = formFields.safeParse(draft.fields);
  const titleOk = draft.title.trim().length > 0;
  const valid = check.success && titleOk;
  const dirty = !sameDraft(draft, { title: formRef.current.title, description: formRef.current.description, fields: formRef.current.fields });

  useEffect(() => {
    if (!dirty) {
      setStatus((s) => (s === "error" ? s : "saved"));
      return;
    }
    if (!valid) {
      setStatus("invalid");
      setProblem(!titleOk ? "Give the form a title to save it." : (check.error?.issues[0]?.message ?? "Check the questions"));
      return;
    }
    setProblem(null);
    const t = setTimeout(async () => {
      if (savingRef.current) return;
      savingRef.current = true;
      setStatus("saving");
      const d = draftRef.current;
      try {
        await save.mutateAsync({ version: formRef.current.version, title: d.title.trim(), description: d.description, fields: d.fields });
        setStatus("saved");
      } catch (e) {
        setStatus("error");
        setProblem(e instanceof ApiClientError && e.code === "version_conflict" ? "Someone else changed this form. Reload to see their changes." : errorReason(e, "Couldn't save"));
      } finally {
        savingRef.current = false;
      }
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, form.version, dirty, valid]);

  const setField = (i: number, f: FormField) => setDraft((d) => ({ ...d, fields: d.fields.map((x, j) => (j === i ? f : x)) }));
  const move = (i: number, by: number) =>
    setDraft((d) => {
      const list = [...d.fields];
      const j = i + by;
      if (j < 0 || j >= list.length) return d;
      [list[i], list[j]] = [list[j]!, list[i]!];
      return { ...d, fields: list };
    });
  const add = (type: FieldType) => setDraft((d) => ({ ...d, fields: [...d.fields, emptyField(type)] }));

  return (
    <div className="mx-auto max-w-3xl space-y-3" data-testid="form-builder">
      <div className="flex h-5 items-center justify-end text-xs text-muted-foreground" aria-live="polite" data-testid="save-state">
        {status === "saving" ? "Saving…" : status === "saved" ? "All changes saved" : status === "invalid" ? <span className="text-amber-600 dark:text-amber-400">{problem}</span> : <span className="text-destructive">{problem}</span>}
      </div>
      <div className="rounded-2xl border border-t-4 border-t-foreground bg-card p-5 shadow-(--card-shadow) md:p-6">
        <Input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          maxLength={200}
          aria-label="Form title"
          placeholder="Form title"
          className="h-auto border-0 px-0 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-2xl"
        />
        <Textarea
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          maxLength={2000}
          rows={2}
          aria-label="Form description"
          placeholder="Description (optional): what is this form for, and what happens next?"
          className="mt-1 min-h-0 resize-none border-0 px-0 text-[15px] text-muted-foreground shadow-none focus-visible:ring-0"
        />
      </div>

      {draft.fields.map((f, i) => (
        <QuestionCard
          key={f.id}
          field={f}
          index={i}
          count={draft.fields.length}
          onChange={(nf) => setField(i, nf)}
          onMove={(by) => move(i, by)}
          onCopy={() => setDraft((d) => ({ ...d, fields: [...d.fields.slice(0, i + 1), { ...f, id: newFieldId(), label: f.label ? `${f.label} (copy)` : "" }, ...d.fields.slice(i + 1)] }))}
          onRemove={() => setDraft((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== i) }))}
        />
      ))}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="w-full border-dashed bg-card" disabled={draft.fields.length >= 50}>
            <Plus /> Add question
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-56">
          {FIELD_TYPES.map((t) => {
            const I = FIELD_ICON[t];
            return (
              <DropdownMenuItem key={t} onSelect={() => add(t)}>
                <I /> {FIELD_LABEL[t]}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function QuestionCard({
  field: f,
  index,
  count,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  field: FormField;
  index: number;
  count: number;
  onChange: (f: FormField) => void;
  onMove: (by: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const [showHelp, setShowHelp] = useState(!!f.help);
  const choice = f.type === "dropdown" || f.type === "checkbox";
  const changeType = (t: FieldType) =>
    onChange({ ...f, type: t, options: t === "dropdown" || t === "checkbox" ? (f.options.length ? f.options : ["Option 1"]) : f.options });
  return (
    <div className="group/q rounded-xl border bg-card p-4 shadow-(--card-shadow) focus-within:border-foreground/25 md:p-5" data-testid="question-editor">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Input
          value={f.label}
          onChange={(e) => onChange({ ...f, label: e.target.value })}
          placeholder="Question"
          aria-label={`Question ${index + 1}`}
          maxLength={300}
          className={cn("h-10 flex-1 bg-muted/30 text-[15px] font-medium", !f.label.trim() && "border-amber-500/50")}
        />
        <Select value={f.type} onValueChange={(v) => changeType(v as FieldType)}>
          <SelectTrigger className="h-10 w-full sm:w-44" aria-label="Question type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.map((t) => {
              const I = FIELD_ICON[t];
              return (
                <SelectItem key={t} value={t}>
                  <I /> {FIELD_LABEL[t]}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>
      {showHelp ? (
        <Input value={f.help} onChange={(e) => onChange({ ...f, help: e.target.value })} placeholder="Help text shown under the question" maxLength={500} className="mt-2 h-8 text-[13px]" aria-label="Help text" />
      ) : null}

      <div className="mt-3">
        {choice ? <OptionsEditor field={f} onChange={onChange} /> : null}
        {f.type === "rating" ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Stars:</span>
            <Select value={String(f.max)} onValueChange={(v) => onChange({ ...f, max: Number(v) })}>
              <SelectTrigger size="sm" className="w-20" aria-label="Number of stars"><SelectValue /></SelectTrigger>
              <SelectContent>{[3, 4, 5, 6, 7, 8, 9, 10].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
            </Select>
            <span className="flex">{Array.from({ length: f.max }, (_, i) => <Star key={i} className="size-4 text-muted-foreground/40" />)}</span>
          </div>
        ) : null}
        {!choice && f.type !== "rating" ? <FieldPreview type={f.type} /> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1 border-t pt-3">
        <button type="button" onClick={() => { if (showHelp) onChange({ ...f, help: "" }); setShowHelp(!showHelp); }} className="mr-auto rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
          {showHelp ? "Remove help text" : "Add help text"}
        </button>
        <IconAction label="Move up" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp /></IconAction>
        <IconAction label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown /></IconAction>
        <IconAction label="Duplicate" onClick={onCopy}><Copy /></IconAction>
        <IconAction label="Delete question" onClick={onRemove}><Trash2 /></IconAction>
        <span className="mx-1 h-5 w-px bg-border" />
        <label className="flex cursor-pointer items-center gap-2 pl-1 text-sm">
          Required
          <Switch checked={f.required} onCheckedChange={(required) => onChange({ ...f, required })} aria-label="Required" />
        </label>
      </div>
    </div>
  );
}

function IconAction({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled}>{children}</Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function FieldPreview({ type }: { type: FieldType }) {
  const text: Record<string, string> = {
    short_text: "Short answer",
    long_text: "Long answer",
    date: "Day, month, year",
    file: "Up to 3 files, 4 MB in total",
  };
  const I = FIELD_ICON[type];
  return (
    <div className={cn("flex items-center gap-2 border-b border-dashed pb-1.5 text-sm text-muted-foreground/70", type === "long_text" ? "w-full" : "w-full sm:w-2/3")}>
      <I className="size-3.5" /> {text[type]}
    </div>
  );
}

function OptionsEditor({ field: f, onChange }: { field: FormField; onChange: (f: FormField) => void }) {
  const Mark = f.type === "checkbox" ? ListChecks : ChevronDown;
  const set = (i: number, v: string) => onChange({ ...f, options: f.options.map((o, j) => (j === i ? v : o)) });
  return (
    <div className="space-y-1.5">
      {f.options.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          {f.type === "checkbox" ? <span className="size-4 shrink-0 rounded-[4px] border" /> : <span className="w-4 shrink-0 text-center text-xs text-muted-foreground tabular-nums">{i + 1}.</span>}
          <Input value={o} onChange={(e) => set(i, e.target.value)} placeholder={`Option ${i + 1}`} maxLength={200} className="h-8 flex-1" aria-label={`Option ${i + 1}`} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove option ${i + 1}`} disabled={f.options.length <= 1} onClick={() => onChange({ ...f, options: f.options.filter((_, j) => j !== i) })}>
            <X />
          </Button>
        </div>
      ))}
      <button
        type="button"
        disabled={f.options.length >= 50}
        onClick={() => onChange({ ...f, options: [...f.options, `Option ${f.options.length + 1}`] })}
        className="ml-6 inline-flex items-center gap-1.5 rounded px-1.5 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Mark className="size-3.5" /> Add option
      </button>
      {f.type === "dropdown" ? <p className="ml-6 text-xs text-muted-foreground">Tip: options named Urgent, High, Medium or Low can set a ticket&apos;s priority.</p> : null}
    </div>
  );
}
