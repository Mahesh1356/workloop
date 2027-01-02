"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { BRAND_TINT, BrandTile, type Brand } from "./brand-logo";

/**
 * The card and side panel used for apps on the Integrations tab, Settings › AI
 * connection and Settings › Chat apps: a card with the important facts, and a
 * click opens a panel like a ticket's details with everything else.
 */

export type CardStatus = { label: string; tone: "on" | "off" | "muted" };

export function StatusDot({ s, pill }: { s: CardStatus; pill?: boolean }) {
  if (pill && s.tone === "on") {
    return (
      <span className="inline-flex h-5 items-center gap-1.5 rounded-full bg-success/12 px-2 text-2xs font-medium text-success">
        <span aria-hidden className="size-1.5 rounded-full bg-current" />
        {s.label}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", s.tone === "on" ? "font-medium text-success" : "text-muted-foreground")}>
      <span aria-hidden className={cn("size-1.5 rounded-full", s.tone === "on" ? "bg-(--tone-green)" : s.tone === "off" ? "border border-muted-foreground/60" : "bg-muted-foreground/40")} />
      {s.label}
    </span>
  );
}

function Tile({ brand, icon, className }: { brand?: Brand; icon?: ReactNode; className?: string }) {
  if (brand) return <BrandTile brand={brand} tinted className={className} />;
  return <span className={cn("wl-tile flex size-10 shrink-0 items-center justify-center rounded-xl [--tint:var(--muted-foreground)]", className)}>{icon}</span>;
}

export function AppCard({ brand, icon, name, status, text, summary, badges, action, onOpen, testId, loading }: {
  brand?: Brand;
  icon?: ReactNode;
  name: string;
  status: CardStatus;
  text: ReactNode;
  /** One line of the facts that matter most, like "2 repositories" or a failure. */
  summary?: ReactNode;
  badges?: ReactNode;
  /** A shortcut button; pressing it doesn't also open the panel. */
  action?: ReactNode;
  onOpen: () => void;
  testId?: string;
  /** Whether it's connected isn't known yet: shimmer the status instead of guessing "Not connected". */
  loading?: boolean;
}) {
  return (
    <li
      role="button"
      tabIndex={0}
      aria-label={loading ? `${name}. Open details` : `${name}: ${status.label}. Open details`}
      aria-busy={loading || undefined}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); }
      }}
      style={brand ? { ["--tint" as string]: BRAND_TINT[brand] } : undefined}
      className="group flex cursor-pointer flex-col rounded-xl border bg-card p-4 text-left shadow-xs transition-all outline-none hover:-translate-y-px hover:border-[color:color-mix(in_oklab,var(--tint,var(--foreground))_40%,var(--border))] hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      data-testid={testId}
    >
      <div className="flex items-start gap-3">
        <Tile brand={brand} icon={icon} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{name}</h3>
          <div className="mt-0.5">{loading ? <Skeleton className="mt-1 h-3 w-20" /> : <StatusDot s={status} pill />}</div>
        </div>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-xs leading-relaxed text-muted-foreground">{text}</p>
      {summary && !loading ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-testid={testId ? `${testId}-summary` : undefined}>{summary}</p>
      ) : null}
      {badges || action ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          {badges ? <div className="flex min-w-0 flex-1 flex-wrap gap-1">{badges}</div> : <div className="flex-1" />}
          {action ? (
            <div className="ml-auto shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{action}</div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function AppPanel({ open, onClose, brand, icon, name, status, text, note, aside, children, testId = "app-panel" }: {
  open: boolean;
  onClose: () => void;
  brand?: Brand;
  icon?: ReactNode;
  name: string;
  status: CardStatus;
  text: ReactNode;
  /** A line under the description, such as a warning. */
  note?: ReactNode;
  /** Something next to the title, such as an on/off switch. */
  aside?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  const openedAt = useRef(0);
  useEffect(() => {
    if (open) openedAt.current = Date.now();
  }, [open]);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl"
        data-testid={testId}
        // Opened from a button on a card, the panel can see that same press, or the button
        // taking focus, as a click outside it and close at once. Ignore those for a moment.
        onInteractOutside={(e) => {
          if (Date.now() - openedAt.current < 400) {
            e.preventDefault();
          }
        }}
      >
        <div
          className="flex items-start gap-3 border-b bg-[color-mix(in_oklab,var(--tint,var(--muted))_7%,transparent)] p-5 pr-12"
          style={brand ? { ["--tint" as string]: BRAND_TINT[brand] } : undefined}
        >
          <Tile brand={brand} icon={icon} className="size-10" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base">{name}</SheetTitle>
            <div className="mt-1"><StatusDot s={status} pill /></div>
            <SheetDescription className="mt-1.5 text-ui">{text}</SheetDescription>
            {note}
          </div>
          {aside ? <div className="shrink-0 pt-1">{aside}</div> : null}
        </div>
        <div className="min-w-0 space-y-6 p-5">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <h3 className="text-ui font-semibold">{title}</h3>
      {children}
    </section>
  );
}
