"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { BrandTile, type Brand } from "./brand-logo";

/**
 * The card and side panel used for apps on the Integrations tab, Settings › AI
 * connection and Settings › Chat apps: a card with the important facts, and a
 * click opens a panel like a ticket's details with everything else.
 */

export type CardStatus = { label: string; tone: "on" | "off" | "muted" };

export function StatusDot({ s }: { s: CardStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", s.tone === "on" ? "font-medium text-foreground" : "text-muted-foreground")}>
      <span aria-hidden className={cn("size-1.5 rounded-full", s.tone === "on" ? "bg-foreground" : s.tone === "off" ? "border border-muted-foreground/60" : "bg-muted-foreground/40")} />
      {s.label}
    </span>
  );
}

function Tile({ brand, icon, className }: { brand?: Brand; icon?: ReactNode; className?: string }) {
  if (brand) return <BrandTile brand={brand} className={className} />;
  return <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background", className)}>{icon}</span>;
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
      className="flex cursor-pointer flex-col rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={testId}
    >
      <div className="flex items-start gap-3">
        <Tile brand={brand} icon={icon} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{name}</h3>
          {loading ? <Skeleton className="mt-1 h-3 w-20" /> : <StatusDot s={status} />}
        </div>
      </div>
      <p className="mt-3 flex-1 text-[13px] leading-relaxed text-muted-foreground">{text}</p>
      {summary && !loading ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-testid={testId ? `${testId}-summary` : undefined}>{summary}</p>
      ) : null}
      {badges || action ? (
        <div className="mt-3 flex flex-col gap-2">
          {badges ? <div className="flex min-w-0 flex-wrap gap-1">{badges}</div> : null}
          {action ? (
            <div className="flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{action}</div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function AppPanel({ open, onClose, onOpened, brand, icon, name, status, text, note, aside, children, testId = "app-panel" }: {
  open: boolean;
  onClose: () => void;
  /** Called once the panel is open, so a window opened from it stacks on top of it. */
  onOpened?: () => void;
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
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl" data-testid={testId}>
        {open ? <AfterMount run={onOpened} /> : null}
        <div className="flex items-start gap-3 border-b p-5 pr-12">
          <Tile brand={brand} icon={icon} className="size-10" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base">{name}</SheetTitle>
            <StatusDot s={status} />
            <SheetDescription className="mt-1.5 text-[13px]">{text}</SheetDescription>
            {note}
          </div>
          {aside ? <div className="shrink-0 pt-1">{aside}</div> : null}
        </div>
        <div className="min-w-0 space-y-6 p-5">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** Runs `run` once, a frame after the panel's content is on the page. */
function AfterMount({ run }: { run?: () => void }) {
  const ref = useRef(run);
  useEffect(() => {
    ref.current = run;
  });
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.());
    return () => cancelAnimationFrame(id);
  }, []);
  return null;
}

export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}
