"use client";

import { useRef, type ReactNode } from "react";
import { ClipboardList, Paperclip, Star, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Chip } from "@/components/common/chips";
import { prettyBytes } from "@/lib/shared/file-rules";
import { FORM_FILES_PER_FIELD, type FormField } from "@/lib/shared/forms";
import { cn } from "@/lib/utils";

/** The Form badge: one colour for every ticket that came from a form. */
export const FORM_TINT = "[--tint:#0e9f9a]";

export function FormBadge({ className, title }: { className?: string; title?: string }) {
  return (
    <Chip tone="tint" className={cn(FORM_TINT, className)} title={title ?? "Came in through a form"} data-testid="form-badge">
      <ClipboardList /> Form
    </Chip>
  );
}

export type FillValue = string | number | string[] | File[] | null | undefined;
export type FillValues = Record<string, FillValue>;

/** One question as the person filling the form sees it. */
export function FieldInput({
  field,
  value,
  onChange,
  error,
  disabled,
}: {
  field: FormField;
  value: FillValue;
  onChange: (v: FillValue) => void;
  error?: string;
  disabled?: boolean;
}) {
  const id = `q-${field.id}`;
  let input: ReactNode;
  switch (field.type) {
    case "short_text":
      input = <Input id={id} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} maxLength={300} disabled={disabled} aria-invalid={!!error} placeholder="Your answer" />;
      break;
    case "long_text":
      input = <Textarea id={id} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} maxLength={10000} rows={4} disabled={disabled} aria-invalid={!!error} placeholder="Your answer" />;
      break;
    case "dropdown":
      input = (
        <Select value={(value as string) || undefined} onValueChange={(v) => onChange(v)} disabled={disabled}>
          <SelectTrigger id={id} className="w-full sm:w-72" aria-invalid={!!error}>
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((o) => (
              <SelectItem key={o} value={o}>{o}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
      break;
    case "checkbox": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      input = (
        <div className="space-y-2" id={id} role="group">
          {field.options.map((o) => (
            <label key={o} className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                checked={list.includes(o)}
                disabled={disabled}
                onCheckedChange={(c) => onChange(c ? [...list, o] : list.filter((x) => x !== o))}
              />
              {o}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "date":
      input = <Input id={id} type="date" value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-invalid={!!error} className="w-full sm:w-52" />;
      break;
    case "rating":
      input = <Rating id={id} max={field.max} value={typeof value === "number" ? value : 0} onChange={(n) => onChange(n)} disabled={disabled} />;
      break;
    case "file":
      input = <FilePick id={id} files={Array.isArray(value) ? (value as File[]) : []} onChange={onChange} disabled={disabled} />;
      break;
  }
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-(--card-shadow) md:p-5", error && "border-destructive/50")} data-testid={`question-${field.id}`}>
      <label htmlFor={id} className="block text-[15px] font-medium">
        {field.label || "Untitled question"}
        {field.required ? <span className="ml-1 text-destructive" aria-label="required">*</span> : null}
      </label>
      {field.help ? <p className="mt-1 text-ui text-muted-foreground">{field.help}</p> : null}
      <div className="mt-3">{input}</div>
      {error ? <p className="mt-2 text-xs text-destructive" role="alert">{error}</p> : null}
    </div>
  );
}

function Rating({ id, max, value, onChange, disabled }: { id: string; max: number; value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div id={id} role="radiogroup" className="flex flex-wrap gap-1">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of ${max}`}
          disabled={disabled}
          onClick={() => onChange(value === n ? 0 : n)}
          className="rounded-md p-1 text-muted-foreground/50 transition-colors hover:text-(--tone-yellow) disabled:opacity-60"
        >
          <Star className={cn("size-6", n <= value && "fill-(--tone-yellow) text-(--tone-yellow)")} />
        </button>
      ))}
    </div>
  );
}

function FilePick({ id, files, onChange, disabled }: { id: string; files: File[]; onChange: (v: File[]) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2">
      <input
        ref={ref}
        id={id}
        type="file"
        multiple
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const add = Array.from(e.target.files ?? []);
          onChange([...files, ...add].slice(0, FORM_FILES_PER_FIELD));
          e.target.value = "";
        }}
      />
      {files.map((f, i) => (
        <div key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm">
          <Paperclip className="size-3.5 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
          <span className="text-xs text-muted-foreground">{prettyBytes(f.size)}</span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
      {files.length < FORM_FILES_PER_FIELD ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => ref.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent/40 hover:text-foreground sm:w-auto sm:px-6"
        >
          <Paperclip className="size-4" /> Add a file
        </button>
      ) : null}
      <p className="text-xs text-muted-foreground">Up to {FORM_FILES_PER_FIELD} files, 4 MB in total.</p>
    </div>
  );
}
