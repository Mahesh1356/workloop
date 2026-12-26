"use client";

import type { CSSProperties } from "react";
import { FileText, Link2, ListChecks, MessagesSquare, Paperclip, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT, TONE } from "@/lib/shared/tones";

/**
 * A soft accent per ticket section, so the sections of a ticket are easy to tell apart at
 * a glance. Accents only tell equals apart, never good or bad (docs/ui-rules.md, Colour).
 * Activity is the main log, so it stays grey.
 */
export const SECTION_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  "Sub-tasks": { icon: ListChecks, tone: ACCENT.blue },
  Links: { icon: Link2, tone: ACCENT.violet },
  Attachments: { icon: Paperclip, tone: ACCENT.pink },
  "Linked docs": { icon: FileText, tone: ACCENT.teal },
  Activity: { icon: MessagesSquare, tone: TONE.neutral },
};

/** The small tinted icon square before a section title. Renders nothing for unknown titles. */
export function SectionIcon({ title, className }: { title: string; className?: string }) {
  const look = SECTION_LOOK[title];
  if (!look) return null;
  const I = look.icon;
  return (
    <span className={cn("tint-square grid size-5 shrink-0 place-items-center rounded-md", className)} style={{ "--tint": look.tone } as CSSProperties} aria-hidden>
      <I className="size-3" />
    </span>
  );
}

/** The item count after a section title, tinted in the section's colour. */
export function SectionCount({ title, count }: { title: string; count: React.ReactNode }) {
  const look = SECTION_LOOK[title];
  return (
    <span
      className={cn("rounded-full px-1.5 text-2xs font-medium tabular-nums", look ? "tint" : "text-muted-foreground")}
      style={look ? ({ "--tint": look.tone } as CSSProperties) : undefined}
    >
      {count}
    </span>
  );
}
