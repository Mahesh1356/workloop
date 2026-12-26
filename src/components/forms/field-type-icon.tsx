import type { CSSProperties } from "react";
import { AlignLeft, CalendarDays, CheckSquare, ChevronDown, Paperclip, Star, Type, type LucideIcon } from "lucide-react";
import type { FieldType } from "@/lib/shared/forms";
import { cn } from "@/lib/utils";
import { ACCENT } from "@/lib/shared/tones";

/** The icon for each kind of question. */
export const FIELD_ICON: Record<FieldType, LucideIcon> = {
  short_text: Type,
  long_text: AlignLeft,
  dropdown: ChevronDown,
  checkbox: CheckSquare,
  date: CalendarDays,
  file: Paperclip,
  rating: Star,
};

/**
 * An accent per group of question kinds, so they're easy to tell apart in the builder,
 * responses and summary: text is blue, choices violet, dates teal, files pink.
 */
export const FIELD_TINT: Record<FieldType, string> = {
  short_text: ACCENT.blue,
  long_text: ACCENT.blue,
  dropdown: ACCENT.violet,
  checkbox: ACCENT.violet,
  rating: ACCENT.violet,
  date: ACCENT.teal,
  file: ACCENT.pink,
};

/** A question's kind as a small coloured tile with its icon. */
export function FieldTypeIcon({ type, size = "md", className }: { type: FieldType; size?: "sm" | "md"; className?: string }) {
  const I = FIELD_ICON[type];
  return (
    <span
      className={cn("tint inline-flex shrink-0 items-center justify-center border", size === "sm" ? "size-5 rounded [&_svg]:size-3" : "size-7 rounded-md [&_svg]:size-3.5", className)}
      style={{ "--tint": FIELD_TINT[type] } as CSSProperties}
      aria-hidden
    >
      <I />
    </span>
  );
}

/** Just the icon, in its colour (for menu items). */
export function FieldTypeGlyph({ type, className }: { type: FieldType; className?: string }) {
  const I = FIELD_ICON[type];
  return <I className={className} style={{ color: FIELD_TINT[type] }} aria-hidden />;
}
