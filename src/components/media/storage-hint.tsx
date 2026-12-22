"use client";

import { HardDrive } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Rough sizes, so people can judge what fills the Supabase Free plan (500 MB database, 1 GB files). */
export const STORAGE_HINTS = {
  attachment: "Uses file storage: about 200–600 KB per compressed image, files count at their full size.",
  "doc-image": "Uses file storage: about 200–600 KB per image after compression.",
  "version-history": "Uses database space: about 5–50 KB per saved version of a page.",
  "activity-history": "Uses database space: about 0.5–1 KB per recorded change.",
  avatar: "Uses file storage: about 20–60 KB per picture.",
} as const;

export type StorageHintKind = keyof typeof STORAGE_HINTS;

/**
 * Small "uses extra storage" badge with a tooltip. Place it next to features
 * that fill storage (attachments, doc images, version history, activity history).
 */
export function StorageHint({ kind, text, label, className }: { kind?: StorageHintKind; text?: string; label?: string; className?: string }) {
  const tip = text ?? (kind ? STORAGE_HINTS[kind] : "Uses extra storage.");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          tabIndex={0}
          aria-label={tip}
          className={cn(
            "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 text-[11px] font-medium text-amber-700 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-amber-300",
            className,
          )}
        >
          <HardDrive className="size-3" />
          {label ? <span>{label}</span> : null}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-xs">{tip}</TooltipContent>
    </Tooltip>
  );
}
