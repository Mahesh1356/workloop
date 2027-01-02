"use client";

import { useState, type ReactNode } from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { Check, Users } from "lucide-react";
import { PickerCheck, PickerTrigger } from "@/components/ui/picker-trigger";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

import { UserAvatar } from "@/components/common/user-avatar";
import { cn } from "@/lib/utils";
import type { PersonLite } from "@/lib/client/types";

/** Radio options rendered as selectable cards (Scrum vs Kanban, visibility). */
export function ChoiceCards<T extends string>({
  value,
  onChange,
  options,
  disabled,
  className,
  name,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; title: string; description: string; icon: ReactNode }[];
  disabled?: boolean;
  className?: string;
  name?: string;
}) {
  return (
    <RadioGroupPrimitive.Root
      value={value}
      onValueChange={(v) => onChange(v as T)}
      disabled={disabled}
      className={cn("grid gap-2 sm:grid-cols-2", className)}
      aria-label={name}
    >
      {options.map((o) => (
        <RadioGroupPrimitive.Item
          key={o.value}
          value={o.value}
          className={cn(
            "group relative flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors outline-none",
            "hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
            "data-[state=checked]:border-primary data-[state=checked]:bg-primary/[0.04] data-[state=checked]:ring-1 data-[state=checked]:ring-primary",
          )}
        >
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground group-data-[state=checked]:bg-primary group-data-[state=checked]:text-primary-foreground [&_svg]:size-4">
            {o.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{o.title}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{o.description}</span>
          </span>
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full border group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary">
            <Check className="size-2.5 text-primary-foreground opacity-0 group-data-[state=checked]:opacity-100" />
          </span>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}

/** Searchable person combobox. */
export function PersonPicker({
  people,
  value,
  onChange,
  placeholder = "Choose a person",
  disabled,
  allowNone,
  className,
}: {
  people: PersonLite[];
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  allowNone?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = people.find((p) => p.user_id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <PickerTrigger aria-expanded={open} placeholder={!current} className={className}>
          {current ? (
            <>
              <UserAvatar user={current} size="xs" />
              <span className="truncate">{current.display_name}</span>
            </>
          ) : (
            placeholder
          )}
        </PickerTrigger>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search people…" />
          <CommandList>
            <CommandEmpty>No one found.</CommandEmpty>
            <CommandGroup>
              {allowNone ? (
                <CommandItem value="__none" onSelect={() => { onChange(null); setOpen(false); }}>
                  <UserAvatar user={null} size="xs" /> No lead
                </CommandItem>
              ) : null}
              {people.map((p) => (
                <CommandItem key={p.user_id} value={`${p.display_name} ${p.email}`} onSelect={() => { onChange(p.user_id); setOpen(false); }}>
                  <UserAvatar user={p} size="xs" />
                  <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
                  <PickerCheck on={value === p.user_id} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function TeamAvatar({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground", className)}>
      <Users className="size-3.5" />
    </span>
  );
}

/** Labelled form row: label + hint on the left (desktop), control on the right. */
/** Colours an icon tile before a row's label can take, the same soft tints as the rest of the app. */
export type RowTone = "green" | "yellow" | "red" | "blue" | "violet" | "cyan" | "pink" | "orange";

export function FieldRow({ label, hint, children, htmlFor, icon, tone = "blue" }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; /** A coloured icon tile before the label. */ icon?: ReactNode; tone?: RowTone }) {
  return (
    <div className="@container">
      {/* Two columns only when this row itself is wide enough, not the window (tablets with the menus open). */}
      <div className="grid gap-2 py-4 @2xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] @2xl:gap-8">
        <div className={icon ? "flex items-start gap-3" : undefined}>
          {icon ? (
            <span className="wl-tile mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4" style={{ ["--tint" as string]: `var(--tone-${tone})` }}>{icon}</span>
          ) : null}
          <div className="min-w-0">
            <label htmlFor={htmlFor} className="text-sm font-medium">{label}</label>
            {hint ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
          </div>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
