"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronDown, Copy, GripHorizontal, ListChecks, Plus, Star, Trash2, X } from "lucide-react";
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
import { hueColor } from "@/lib/shared/item-color";
import { useSaveForm } from "./hooks";
import { FIELD_ICON, FIELD_TINT, FieldTypeGlyph } from "./field-type-icon";
import type { Form } from "./types";

export { FIELD_ICON } from "./field-type-icon";

type Draft = { title: string; description: string; fields: FormField[] };
/** JSON with sorted keys: the database stores questions as jsonb, which reorders keys. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
const sameDraft = (a: Draft, b: Draft) => stable(a) === stable(b);

/**
 * Questions tab: edit the title, description and questions. Saves by itself a moment
 * after each change. Once the form is published, what it saves are unpublished
 * changes: they go live when someone presses Publish changes.
 */
export function FormBuilder({ form, onDirtyChange }: { form: Form; onDirtyChange?: (dirty: boolean) => void }) {
  const save = useSaveForm(form.id);
  const base: Draft = form.draft ?? { title: form.title, description: form.description, fields: form.fields };
  const [draft, setDraft] = useState<Draft>(base);
  const [saveError, setSaveError] = useState<string | null>(null);

  const check = useMemo(() => formFields.safeParse(draft.fields), [draft.fields]);
  const title = draft.title.trim();
  const titleOk = title.length > 0;
  const valid = check.success && titleOk;
  const dirty = !sameDraft(check.success ? { ...draft, title, fields: check.data } : draft, base);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const invalidText = !titleOk ? "Give the form a title to save it." : (check.error?.issues[0]?.message ?? "Check the questions");
  const pending = save.isPending;
  const { mutateAsync } = save;

  // Save a moment after the last change. The effect runs again for every change, so the timer always holds the latest draft.
  useEffect(() => {
    if (!dirty || !titleOk || !check.success || pending) return;
    const t = setTimeout(() => {
      mutateAsync({ version: form.version, title, description: draft.description, fields: check.data })
        .then(() => setSaveError(null))
        .catch((e) =>
          setSaveError(e instanceof ApiClientError && e.code === "version_conflict" ? "Someone else changed this form. Reload to see their changes." : errorReason(e, "Couldn't save")),
        );
    }, 700);
    return () => clearTimeout(t);
  }, [check, draft.description, form.version, dirty, title, titleOk, pending, mutateAsync]);

  const setField = (i: number, f: FormField) => setDraft((d) => ({ ...d, fields: d.fields.map((x, j) => (j === i ? f : x)) }));
  const move = (i: number, by: number) =>
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.fields.length) return d;
      return { ...d, fields: arrayMove(d.fields, i, j) };
    });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setDraft((d) => {
      const from = d.fields.findIndex((f) => f.id === active.id);
      const to = d.fields.findIndex((f) => f.id === over.id);
      return from < 0 || to < 0 ? d : { ...d, fields: arrayMove(d.fields, from, to) };
    });
  };
  const savedText = !form.published_at ? "All changes saved · not published yet" : form.draft ? "All changes saved · not live until you publish" : "All changes saved";
  const add = (type: FieldType) => setDraft((d) => ({ ...d, fields: [...d.fields, emptyField(type)] }));

  return (
    <div className="space-y-3" data-testid="form-builder">
      <div className="flex h-5 items-center justify-end text-xs text-muted-foreground" aria-live="polite" data-testid="save-state">
        {pending ? "Saving…" : dirty && !valid ? <span className="text-warning">{invalidText}</span> : saveError ? <span className="text-destructive">{saveError}</span> : dirty ? "Saving…" : savedText}
      </div>
      <div className="rounded-2xl border border-t-4 bg-card p-5 shadow-(--card-shadow) md:p-6" style={{ borderTopColor: hueColor(form.id) }}>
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

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={draft.fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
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
      </SortableContext>
      </DndContext>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="w-full border-dashed bg-card" disabled={draft.fields.length >= 50}>
            <Plus /> Add question
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-56">
          {FIELD_TYPES.map((t) => {
            return (
              <DropdownMenuItem key={t} onSelect={() => add(t)}>
                <FieldTypeGlyph type={t} /> {FIELD_LABEL[t]}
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
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition };
  const choice = f.type === "dropdown" || f.type === "checkbox";
  const changeType = (t: FieldType) =>
    onChange({ ...f, type: t, options: t === "dropdown" || t === "checkbox" ? (f.options.length ? f.options : ["Option 1"]) : f.options });
  return (
    <div ref={setNodeRef} style={style} className={cn("relative", isDragging && "z-10")}>
    {/* The question's number, outside its card: in the left margin on wide screens, above the card on small ones. */}
    <span
      className="mb-1.5 inline-flex size-6 items-center justify-center rounded-md border bg-muted text-xs font-semibold text-foreground tabular-nums xl:absolute xl:top-5 xl:right-full xl:mr-3 xl:mb-0 xl:size-8"
      title={`Question ${index + 1}`}
      data-testid="question-number"
    >
      {index + 1}
    </span>
    <div className={cn("group/q relative rounded-xl border bg-card p-4 pt-5 shadow-(--card-shadow) focus-within:border-foreground/25 md:p-5 md:pt-6", isDragging && "border-foreground/25 shadow-lg")} data-testid="question-editor">
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag to move question ${index + 1}`}
        className="absolute top-0.5 left-1/2 flex h-4 w-10 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/50 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
        data-testid="question-drag"
      >
        <GripHorizontal className="size-4" />
      </button>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Input
          value={f.label}
          onChange={(e) => onChange({ ...f, label: e.target.value })}
          placeholder="Question"
          aria-label={`Question ${index + 1}`}
          maxLength={300}
          className={cn("h-10 flex-1 bg-muted/30 text-[15px] font-medium", !f.label.trim() && "border-warning/50")}
        />
        <Select value={f.type} onValueChange={(v) => changeType(v as FieldType)}>
          <SelectTrigger className="h-10 w-full sm:w-44" aria-label="Question type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.map((t) => {
              return (
                <SelectItem key={t} value={t}>
                  <FieldTypeGlyph type={t} /> {FIELD_LABEL[t]}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>
      {showHelp ? (
        <Input value={f.help} onChange={(e) => onChange({ ...f, help: e.target.value })} placeholder="Help text shown under the question" maxLength={500} className="mt-2 h-8 text-ui" aria-label="Help text" />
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
      <I className="size-3.5" style={{ color: FIELD_TINT[type] }} /> {text[type]}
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
