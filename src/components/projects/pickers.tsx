"use client";

import { Check } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { DynamicIcon } from "@/components/common/item-meta";
import { cn } from "@/lib/utils";
import { PROJECT_COLORS, PROJECT_ICONS, STATUS_COLORS } from "./constants";

/** Square project badge: colored tile with a lucide icon (or the key's first letters). */
export function ProjectBadge({ icon, color, label, size = "md", className }: { icon?: string | null; color?: string | null; label?: string; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const s = { sm: "size-6 rounded-md [&_svg]:size-3.5 text-3xs", md: "size-8 rounded-lg [&_svg]:size-4 text-xs", lg: "size-10 rounded-lg [&_svg]:size-5 text-sm", xl: "size-12 rounded-xl [&_svg]:size-6 text-base" }[size];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center font-semibold text-white shadow-sm ring-1 ring-black/5 ring-inset", s, className)}
      style={{ background: `linear-gradient(135deg, ${color ?? "#27272A"}, color-mix(in oklab, ${color ?? "#27272A"} 78%, black))` }}
      aria-hidden
    >
      {icon ? <DynamicIcon name={icon} className="text-current" /> : (label ?? "").slice(0, 2).toUpperCase()}
    </span>
  );
}

/** Icon + color chooser in one popover, used by create and settings. */
export function IconColorPicker({
  icon,
  color,
  onChange,
  label,
  disabled,
}: {
  icon: string | null;
  color: string | null;
  onChange: (v: { icon: string | null; color: string | null }) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        <Button type="button" variant="outline" className="size-12 shrink-0 p-0" aria-label="Choose icon and color">
          <ProjectBadge icon={icon} color={color} label={label} size="lg" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Color</p>
        <ColorSwatches colors={PROJECT_COLORS} value={color} onChange={(c) => onChange({ icon, color: c })} />
        <p className="mt-3 mb-2 text-xs font-medium text-muted-foreground">Icon</p>
        <div className="grid grid-cols-8 gap-1">
          <button
            type="button"
            onClick={() => onChange({ icon: null, color })}
            className={cn("flex size-7 items-center justify-center rounded-md border text-3xs font-semibold text-muted-foreground hover:bg-accent", !icon && "border-primary bg-accent text-foreground")}
            title="Letters"
          >
            Aa
          </button>
          {PROJECT_ICONS.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => onChange({ icon: i, color })}
              className={cn("flex size-7 items-center justify-center rounded-md hover:bg-accent", icon === i && "bg-accent ring-1 ring-primary")}
              title={i}
              aria-label={i}
            >
              <DynamicIcon name={i} color={icon === i ? color : undefined} />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ColorSwatches({ colors, value, onChange, size = "md" }: { colors: readonly string[]; value: string | null | undefined; onChange: (c: string) => void; size?: "sm" | "md" }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={cn(
            "flex items-center justify-center rounded-full ring-offset-2 ring-offset-background transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            size === "md" ? "size-6" : "size-5",
            value?.toLowerCase() === c.toLowerCase() && "ring-2 ring-foreground/60",
          )}
          style={{ background: c }}
          aria-label={`Color ${c}`}
        >
          {value?.toLowerCase() === c.toLowerCase() ? <Check className="size-3 text-white" /> : null}
        </button>
      ))}
    </div>
  );
}

/** Small dot that opens a color palette (statuses, labels, types). */
export function ColorDot({ value, onChange, disabled, colors = STATUS_COLORS }: { value: string | null | undefined; onChange: (c: string) => void; disabled?: boolean; colors?: readonly string[] }) {
  const dot = <span className="block size-3.5 rounded-full ring-1 ring-black/10 ring-inset" style={{ background: value ?? "#c4c4ca" }} />;
  if (disabled) return <span className="inline-flex size-7 items-center justify-center">{dot}</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg hover:bg-accent" aria-label="Change color">
          {dot}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2.5">
        <div className="w-[11.5rem]">
          <ColorSwatches colors={colors} value={value} onChange={onChange} size="sm" />
        </div>
      </PopoverContent>
    </Popover>
  );
}
