"use client";

import { useState } from "react";
import { FileText, SmilePlus } from "lucide-react";
import { DynamicIcon } from "@/components/common/item-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { hueColor } from "@/lib/shared/item-color";
import { cn } from "@/lib/utils";

export const SPACE_ICONS = [
  "book-open", "notebook", "library", "code", "cpu", "server", "rocket", "layers", "boxes", "package",
  "briefcase", "building-2", "landmark", "scale", "users", "handshake", "headphones", "life-buoy", "megaphone", "palette",
  "pen-tool", "lightbulb", "flask-conical", "graduation-cap", "globe", "compass", "map", "target", "flag", "chart-line",
  "calendar", "shield", "wrench", "sparkles", "heart", "star",
] as const;

/** Spaces use one quiet neutral tile, in keeping with the near-black, grey and white look. */
const SPACE_TILE = "bg-foreground/[0.06] text-foreground/80 ring-1 ring-inset ring-foreground/[0.06]";

/** Space badge: a lucide icon on a soft tint picked from the space id. */
/** A space's icon on a tile in the space's own colour (steady per space), so it's easy to tell spaces apart. */
export function SpaceIcon({ id, icon, size = "md", className }: { id?: string; icon: string | null | undefined; size?: "sm" | "md" | "lg"; className?: string }) {
  const box = { sm: "size-5 rounded [&_svg]:size-3", md: "size-7 rounded-md [&_svg]:size-4", lg: "size-10 rounded-lg [&_svg]:size-5" }[size];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", box, id ? "tint border" : SPACE_TILE, className)}
      style={id ? ({ "--tint": hueColor(id) } as React.CSSProperties) : undefined}
      aria-hidden
    >
      <DynamicIcon name={icon || "book-open"} className="size-auto" />
    </span>
  );
}

export function SpaceIconPicker({ id, value, onChange, disabled }: { id: string; value: string | null; onChange: (v: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <button type="button" className="rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Choose an icon">
          <SpaceIcon id={id} icon={value} size="lg" className="transition-transform hover:scale-105" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <div className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">Icon</div>
        <div className="grid grid-cols-8 gap-1">
          {SPACE_ICONS.map((n) => (
            <button
              key={n}
              type="button"
              title={n.replace(/-/g, " ")}
              onClick={() => {
                onChange(n);
                setOpen(false);
              }}
              className={cn(
                "flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
                value === n && "bg-primary/10 text-primary ring-1 ring-primary/40",
              )}
            >
              <DynamicIcon name={n} />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const EMOJI_GROUPS: { label: string; items: string[] }[] = [
  { label: "Work", items: ["📄", "📝", "📌", "📎", "📚", "📖", "🗂️", "📁", "🗓️", "📊", "📈", "🧾", "✅", "☑️", "📋", "🔖", "💼", "🏷️", "🗃️", "📦"] },
  { label: "Ideas", items: ["💡", "🚀", "🎯", "🧠", "✨", "🔥", "⭐", "🌱", "🧪", "🔬", "🛠️", "⚙️", "🔧", "🧩", "🎨", "✏️", "🖊️", "🔍", "🗺️", "🧭"] },
  { label: "People", items: ["👋", "🙌", "🤝", "👥", "🧑‍💻", "👩‍🎨", "🗣️", "💬", "📣", "🎉", "❤️", "🙏", "👀", "😊", "🤔", "🏆", "🎓", "🧑‍🏫", "🫶", "💪"] },
  { label: "Things", items: ["🏠", "🏢", "🌍", "🔒", "🔑", "🛡️", "⚡", "☁️", "🖥️", "📱", "💻", "🧰", "🐛", "📮", "📅", "⏱️", "🧯", "🚦", "🧱", "🪴"] },
];

/** Notion-like page icon: emoji or a plain page glyph. */
export function DocIcon({ icon, className }: { icon: string | null | undefined; className?: string }) {
  if (icon) return <span className={cn("inline-flex shrink-0 items-center justify-center leading-none", className)} aria-hidden>{icon}</span>;
  return <FileText className={cn("shrink-0 text-muted-foreground", className)} aria-hidden />;
}

export function EmojiPicker({
  value,
  onChange,
  disabled,
  trigger,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  disabled?: boolean;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        {trigger ?? (
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-muted-foreground">
            <SmilePlus className="size-4" /> {value ? "Change icon" : "Add icon"}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {EMOJI_GROUPS.map((g) => (
            <div key={g.label}>
              <div className="mb-1 px-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{g.label}</div>
              <div className="grid grid-cols-10 gap-0.5">
                {g.items.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => {
                      onChange(e);
                      setOpen(false);
                    }}
                    className={cn("flex size-7 items-center justify-center rounded-md text-lg hover:bg-accent", value === e && "bg-primary/10 ring-1 ring-primary/40")}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {value ? (
          <div className="mt-2 border-t pt-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-full text-muted-foreground"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              Remove icon
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
