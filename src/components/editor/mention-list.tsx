"use client";

import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { Hash } from "lucide-react";
import { UserAvatar } from "@/components/common/user-avatar";
import { cn } from "@/lib/utils";

export type MentionItem = {
  id: string;
  label: string;
  kind: "user" | "item";
  /** Secondary line: email for people, title for tickets. */
  detail?: string;
  avatar_path?: string | null;
};

export type MentionListHandle = { onKeyDown: (e: KeyboardEvent) => boolean };

/** Popup list for @people and #tickets suggestions (keyboard: up/down/enter/tab). */
export const MentionList = forwardRef<MentionListHandle, { items: MentionItem[]; command: (i: MentionItem) => void; loading?: boolean; char: string }>(
  function MentionList({ items, command, loading, char }, ref) {
    const [active, setActive] = useState(0);
    // Reset the highlight whenever the result list changes.
    const [prevItems, setPrevItems] = useState(items);
    if (prevItems !== items) {
      setPrevItems(items);
      setActive(0);
    }

    useImperativeHandle(ref, () => ({
      onKeyDown: (e) => {
        if (!items.length) return false;
        if (e.key === "ArrowDown") {
          setActive((a) => (a + 1) % items.length);
          return true;
        }
        if (e.key === "ArrowUp") {
          setActive((a) => (a - 1 + items.length) % items.length);
          return true;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          const it = items[active];
          if (it) command(it);
          return true;
        }
        return false;
      },
    }));

    useEffect(() => {
      document.getElementById(`wl-mention-${active}`)?.scrollIntoView({ block: "nearest" });
    }, [active]);

    return (
      <div className="w-72 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg" role="listbox">
        <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {char === "#" ? "Link a ticket" : "Mention someone"}
        </div>
        <div className="max-h-64 overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-2 py-3 text-center text-sm text-muted-foreground">{loading ? "Searching…" : "No matches"}</div>
          ) : (
            items.map((it, i) => (
              <button
                key={`${it.kind}-${it.id}`}
                id={`wl-mention-${i}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  command(it);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                  i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                )}
              >
                {it.kind === "user" ? (
                  <UserAvatar user={{ user_id: it.id, display_name: it.label, avatar_path: it.avatar_path }} size="xs" />
                ) : (
                  <Hash className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="shrink-0 font-medium">{it.label}</span>
                {it.detail ? <span className="truncate text-xs text-muted-foreground">{it.detail}</span> : null}
              </button>
            ))
          )}
        </div>
      </div>
    );
  },
);
