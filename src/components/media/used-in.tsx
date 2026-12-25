"use client";

import { FileText, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UsedIn } from "./types";

/** Pages that were never named are stored as "Untitled". */
function untitled(title: string) {
  const t = title.trim();
  return !t || t === "Untitled";
}

/**
 * Where a file is used, in words: "Ticket · WL-2 Login page" or
 * "Doc · Engineering › Release notes" (for tooltips and screen readers).
 */
export function usedInText(u: UsedIn): string {
  const what =
    u.type === "ticket"
      ? `Ticket · ${u.key ? `${u.key} ` : ""}${u.title}`
      : `Doc · ${u.space_name ? `${u.space_name} › ` : ""}${untitled(u.title) ? "Untitled page" : u.title}`;
  return `${what}${u.via === "link" ? " (linked)" : ""}${u.trashed ? " (in trash)" : ""}`;
}

export function UsedInIcon({ u, className }: { u: UsedIn; className?: string }) {
  const Icon = u.type === "ticket" ? Ticket : FileText;
  return <Icon className={cn("size-3 shrink-0 text-muted-foreground", className)} aria-hidden />;
}

/**
 * The kind of place and where it is, on one line that truncates: "Ticket · WL-2
 * Login page" or "Doc · Engineering › Untitled page" (an unnamed page in grey).
 */
export function UsedInLabel({ u, className }: { u: UsedIn; className?: string }) {
  return (
    <span className={cn("min-w-0 truncate", u.trashed && "line-through", className)}>
      <span className="text-muted-foreground">{u.type === "ticket" ? "Ticket" : "Doc"} · </span>
      {u.type === "ticket" ? (
        <>
          {u.key ? <span className="font-mono text-[0.92em] text-muted-foreground">{u.key} </span> : null}
          <span className={cn(u.trashed && "text-muted-foreground")}>{u.title}</span>
        </>
      ) : (
        <>
          {u.space_name ? <span className="text-muted-foreground">{u.space_name} › </span> : null}
          {untitled(u.title) ? (
            <span className="text-muted-foreground italic">Untitled page</span>
          ) : (
            <span className={cn(u.trashed && "text-muted-foreground")}>{u.title}</span>
          )}
        </>
      )}
    </span>
  );
}
