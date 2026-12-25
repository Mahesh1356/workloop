"use client";

import { cn } from "@/lib/utils";

/** Small icon button for editor toolbars and menus. Keeps the editor's selection (no focus change on press). */
export function ToolButton({
  active,
  disabled,
  onClick,
  label,
  shortcut,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  /** Shown in the tooltip as "Ctrl/⌘ <shortcut>". */
  shortcut?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (Ctrl/⌘ ${shortcut})` : label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5",
        active && "bg-accent text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function ToolDivider() {
  return <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />;
}
