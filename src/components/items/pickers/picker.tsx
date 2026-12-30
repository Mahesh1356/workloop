"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ generic picker */

export type PickerOption = { value: string; label: string; icon?: ReactNode; keywords?: string[]; hint?: ReactNode; group?: string };

export type PickerProps = {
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

export type Common = { variant?: TriggerVariant; disabled?: boolean; className?: string; align?: "start" | "center" | "end"; /** Saving a change to this property: show a small spinner. */ pending?: boolean };

