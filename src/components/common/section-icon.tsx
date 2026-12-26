"use client";

import type { CSSProperties } from "react";
import { FileText, Link2, ListChecks, MessagesSquare, Paperclip, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A soft colour per ticket section, so the sections of a ticket are easy to tell apart at
 * a glance (docs/ui-rules.md, Colour). The colour only marks which section it is.
 */
export const SECTION_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  "Sub-tasks": { icon: ListChecks, tone: "var(--tone-blue)" },
  Links: { icon: Link2, tone: "var(--tone-violet)" },
  Attachments: { icon: Paperclip, tone: "var(--tone-yellow)" },
  "Linked docs": { icon: FileText, tone: "var(--tone-cyan)" },
  Activity: { icon: MessagesSquare, tone: "var(--tone-green)" },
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
