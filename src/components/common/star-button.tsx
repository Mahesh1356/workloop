"use client";

import { Star } from "lucide-react";
import { useToggleStar, type ShortcutKind } from "@/components/app/shell/shortcuts";
import { cn } from "@/lib/utils";

/**
 * Gold star on a card: star or unstar a project, doc space or form for yourself. Shown on
 * hover (always on touch screens) and always when starred. Safe inside a card link.
 */
export function StarButton({ kind, id, name, starred, className }: { kind: ShortcutKind; id: string; name: string; starred: boolean; className?: string }) {
  const toggle = useToggleStar();
  return (
    <button
      type="button"
      aria-label={starred ? `Unstar ${name}` : `Star ${name}`}
      aria-pressed={starred}
      title={starred ? "Unstar" : "Star to keep it at the top"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate({ kind, id, starred: !starred });
      }}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[opacity,color,background-color] hover:bg-accent hover:text-star focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        starred ? "text-star" : "opacity-100 md:opacity-0 md:group-hover:opacity-100",
        className,
      )}
    >
      <Star className={cn("size-4", starred && "fill-current")} />
    </button>
  );
}
